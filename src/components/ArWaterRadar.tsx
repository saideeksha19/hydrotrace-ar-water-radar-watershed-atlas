import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Compass,
  Droplets,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  ScanEye,
  TrendingDown,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { buildDemoNearbyWater } from '../data/demoMode';
import { AR_HORIZON_IMAGE, LOCATION_PRESETS } from '../data/fieldBaseline';
import type {
  NasaSectorNode,
  NasaWaterRadarData,
  NearbyWaterResponse,
} from '../types/hydro';

interface ArWaterRadarProps {
  activeLat: number;
  activeLng: number;
  activeLocationLabel: string;
  radarData: NasaWaterRadarData | null;
  radarLoading: boolean;
  radarError: string | null;
  onChangeCoordinates: (lat: number, lng: number, label: string) => void;
  onRetryFetch: (force?: boolean) => void;
  onCaptureToLab: (dataUrl: string, nasaSummary: string, locationLabel: string) => void;
  demoMode: boolean;
}

type ArFilterType = 'terrain' | 'lens' | 'horizon';
type WaterColorTier = 'more_water' | 'high_water' | 'medium';

interface WaterBandMetric {
  moistureIndexPct: number;
  waterScore: number;
  tier: WaterColorTier;
  tierLabel: string;
  symbol: string;
  hex: string;
  rgbaFill: string;
  rgbaGlow: string;
  hudTextClass: string;
  lightTextClass: string;
}

const CARDINAL_TICKS = [
  { deg: 0, label: 'N' },
  { deg: 45, label: 'NE' },
  { deg: 90, label: 'E' },
  { deg: 135, label: 'SE' },
  { deg: 180, label: 'S' },
  { deg: 225, label: 'SW' },
  { deg: 270, label: 'W' },
  { deg: 315, label: 'NW' },
];

function normalizeAngleDelta(targetDeg: number, headingDeg: number): number {
  return ((targetDeg - headingDeg + 540) % 360) - 180;
}

function wrapDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function headingToCardinal(deg: number): string {
  const idx = Math.round(wrapDeg360(deg) / 45) % 8;
  return CARDINAL_TICKS[idx].label;
}

/**
 * Maps real NASA land hydrology telemetry to the user's 3-color soil-moisture visualization scale:
 * - Red (#EF4444): High Soil Moisture
 * - Green (#22C55E): Elevated modelled soil moisture
 * - Yellow (#EAB308): Medium (moderate / lower ground moisture)
 */
function computeWaterBandMetric(params: {
  surfaceWetnessPct: number;
  rootWetnessPct: number;
  profileWetnessPct: number;
  riverDischargeM3s: number | null;
  waterLevelState: 'high' | 'normal' | 'low';
  waterFinderScore?: number;
  maxScoreInBasin?: number;
}): WaterBandMetric {
  const moistureIndexPct = Math.round(
    params.profileWetnessPct * 0.65 +
      params.rootWetnessPct * 0.25 +
      params.surfaceWetnessPct * 0.1
  );
  const score = params.waterFinderScore ?? moistureIndexPct;
  const peakScore = params.maxScoreInBasin ?? 70;

  const isMoreWater =
    moistureIndexPct >= 62 ||
    score >= Math.max(58, peakScore - 5) ||
    (params.waterLevelState === 'high' && score >= peakScore - 7);

  const isHighWater =
    !isMoreWater &&
    (moistureIndexPct >= 44 || score >= 44 || params.waterLevelState === 'high');

  if (isMoreWater) {
    return {
      moistureIndexPct,
      waterScore: score,
      tier: 'more_water',
      tierLabel: 'High Soil Moisture',
      symbol: 'â–²',
      hex: '#EF4444',
      rgbaFill: 'rgba(239, 68, 68, 0.36)',
      rgbaGlow: 'rgba(248, 113, 113, 0.85)',
      hudTextClass: 'text-red-400',
      lightTextClass: 'text-red-700',
    };
  }

  if (isHighWater) {
    return {
      moistureIndexPct,
      waterScore: score,
      tier: 'high_water',
      tierLabel: 'Elevated Soil Moisture',
      symbol: '▲',
      hex: '#22C55E',
      rgbaFill: 'rgba(34, 197, 94, 0.34)',
      rgbaGlow: 'rgba(74, 222, 128, 0.85)',
      hudTextClass: 'text-green-400',
      lightTextClass: 'text-green-700',
    };
  }

  return {
    moistureIndexPct,
    waterScore: score,
    tier: 'medium',
    tierLabel: 'Medium',
    symbol: '◆',
    hex: '#EAB308',
    rgbaFill: 'rgba(234, 179, 8, 0.30)',
    rgbaGlow: 'rgba(250, 204, 21, 0.82)',
    hudTextClass: 'text-yellow-300',
    lightTextClass: 'text-amber-700',
  };
}

/**
 * Circularly interpolates NASA land-water metrics for any continuous 0..360 degree heading
 * so the soil-moisture visualization shifts smoothly at 60fps without snapping.
 */
function interpolateNasaAtAngle(
  sectors: NasaSectorNode[],
  angleDeg: number,
  maxScoreInBasin: number
) {
  if (sectors.length === 0) {
    return {
      profileWetnessPct: 50,
      rootWetnessPct: 50,
      surfaceWetnessPct: 50,
      waterFinderScore: 50,
      elevationM: null,
      riverDischargeM3s: null,
      metric: computeWaterBandMetric({
        surfaceWetnessPct: 50,
        rootWetnessPct: 50,
        profileWetnessPct: 50,
        riverDischargeM3s: null,
        waterLevelState: 'normal',
        waterFinderScore: 50,
        maxScoreInBasin,
      }),
    };
  }

  const wrapped = wrapDeg360(angleDeg);
  const sectorStep = 45;
  const idx0 = Math.floor(wrapped / sectorStep) % 8;
  const idx1 = (idx0 + 1) % 8;
  const t = (wrapped - idx0 * sectorStep) / sectorStep;
  // Smoothstep easing between 8 NASA sectors
  const s = t * t * (3 - 2 * t);

  const a = sectors[idx0] || sectors[0];
  const b = sectors[idx1] || sectors[0];

  const profileWetnessPct = Math.round(a.profileWetnessPct * (1 - s) + b.profileWetnessPct * s);
  const rootWetnessPct = Math.round(a.rootWetnessPct * (1 - s) + b.rootWetnessPct * s);
  const surfaceWetnessPct = Math.round(a.surfaceWetnessPct * (1 - s) + b.surfaceWetnessPct * s);
  const waterFinderScore = Math.round(a.waterFinderScore * (1 - s) + b.waterFinderScore * s);
  const elevationM =
    a.elevationM !== null && b.elevationM !== null
      ? Math.round(a.elevationM * (1 - s) + b.elevationM * s)
      : null;
  const riverDischargeM3s =
    a.riverDischargeM3s !== null && b.riverDischargeM3s !== null
      ? Number((a.riverDischargeM3s * (1 - s) + b.riverDischargeM3s * s).toFixed(1))
      : null;
  const dominantState = s < 0.5 ? a.waterLevelState : b.waterLevelState;

  return {
    profileWetnessPct,
    rootWetnessPct,
    surfaceWetnessPct,
    waterFinderScore,
    elevationM,
    riverDischargeM3s,
    metric: computeWaterBandMetric({
      surfaceWetnessPct,
      rootWetnessPct,
      profileWetnessPct,
      riverDischargeM3s,
      waterLevelState: dominantState,
      waterFinderScore,
      maxScoreInBasin,
    }),
  };
}

/** Smooth RGB interpolation across Yellow (Moderate Soil Moisture) -> Green (Elevated Soil Moisture) -> Red (High Soil Moisture) */
function sampleFilterRgb(moistureScore: number, maxScore: number): [number, number, number] {
  const norm = Math.max(0, Math.min(1, (moistureScore - 26) / Math.max(25, maxScore - 22)));
  // 0.0 -> Yellow (234, 179, 8)
  // 0.52 -> Green (34, 197, 94)
  // 1.0 -> Red (239, 68, 68)
  if (norm < 0.52) {
    const k = norm / 0.52;
    return [
      Math.round(234 + (34 - 234) * k),
      Math.round(179 + (197 - 179) * k),
      Math.round(8 + (94 - 8) * k),
    ];
  }
  const k = (norm - 0.52) / 0.48;
  return [
    Math.round(34 + (239 - 34) * k),
    Math.round(197 + (68 - 197) * k),
    Math.round(94 + (68 - 94) * k),
  ];
}

export const ArWaterRadar: React.FC<ArWaterRadarProps> = ({
  activeLat,
  activeLng,
  activeLocationLabel,
  radarData,
  radarLoading,
  radarError,
  onChangeCoordinates,
  onRetryFetch,
  onCaptureToLab,
  demoMode,
}) => {
  const [headingDeg, setHeadingDeg] = useState<number>(45);
  const [filterType, setFilterType] = useState<ArFilterType>('terrain');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [compassActive, setCompassActive] = useState<boolean>(false);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [selectedCardinal, setSelectedCardinal] = useState<string>('NE');
  const [manualLat, setManualLat] = useState<string>(activeLat.toFixed(4));
  const [manualLng, setManualLng] = useState<string>(activeLng.toFixed(4));
  const [compassLayerMode, setCompassLayerMode] = useState<
    'profile' | 'root' | 'surface' | 'depth'
  >('profile');
  const [hoveredCardinal, setHoveredCardinal] = useState<string | null>(null);

  // Nearby physical water sources finder (Google Maps Grounding)
  const [nearbyLoading, setNearbyLoading] = useState<boolean>(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyWater, setNearbyWater] = useState<NearbyWaterResponse | null>(null);

  // Zero-latency hardware/pointer animation refs (bypass React re-render cycle per frame)
  const headingRef = useRef<number>(45);
  const pitchOffsetRef = useRef<number>(0);
  const filterTypeRef = useRef<ArFilterType>('terrain');
  const radarDataRef = useRef<NasaWaterRadarData | null>(null);
  const maxScoreRef = useRef<number>(72);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const arCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const horizonBgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const dragStartRef = useRef<{ x: number; heading: number } | null>(null);
  const didAutoStartRef = useRef<boolean>(false);
  const lastUiSyncRef = useRef<number>(0);

  // Direct DOM refs for instant zero-latency text readout inside HUD
  const hudHeadingTextRef = useRef<HTMLSpanElement | null>(null);
  const hudTierBadgeRef = useRef<HTMLSpanElement | null>(null);
  const hudVerdictTextRef = useRef<HTMLSpanElement | null>(null);
  const hudDepthTextRef = useRef<HTMLSpanElement | null>(null);

  const maxScoreInBasin = useMemo(() => {
    const scores = (radarData?.sectors ?? []).map((s) => s.waterFinderScore);
    return scores.length > 0 ? Math.max(...scores) : 72;
  }, [radarData]);

  useEffect(() => {
    filterTypeRef.current = filterType;
  }, [filterType]);

  useEffect(() => {
    radarDataRef.current = radarData;
    maxScoreRef.current = maxScoreInBasin;
  }, [radarData, maxScoreInBasin]);

  useEffect(() => {
    setManualLat(activeLat.toFixed(4));
    setManualLng(activeLng.toFixed(4));
    setNearbyWater(null);
    setNearbyError(null);
  }, [activeLat, activeLng]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async (isAutoAttempt = false) => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!isAutoAttempt) {
        setCameraError('Camera API unavailable in this browser; using Optical Horizon Viewfinder.');
      }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      setCameraActive(false);
      if (!isAutoAttempt) {
        setCameraError(
          err instanceof Error
            ? `Camera unavailable (${err.message}). Optical Horizon AR remains active.`
            : 'Camera unavailable. Optical Horizon AR remains active.'
        );
      }
    }
  }, []);

  const handleRequestGps = useCallback(
    (isAutoAttempt = false) => {
      if (!isAutoAttempt) setGpsError(null);
      if (!navigator.geolocation) {
        if (!isAutoAttempt) setGpsError('Browser geolocation is unavailable.');
        return;
      }
      setGpsLoading(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsLoading(false);
          setGpsError(null);
          const lat = Number(pos.coords.latitude.toFixed(4));
          const lng = Number(pos.coords.longitude.toFixed(4));
          onChangeCoordinates(lat, lng, `My Location (${lat.toFixed(2)}, ${lng.toFixed(2)})`);
        },
        (err) => {
          setGpsLoading(false);
          if (!isAutoAttempt) {
            setGpsError(`Location unavailable (${err.message}). Pick a basin or enter coordinates.`);
          }
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    },
    [onChangeCoordinates]
  );

  // Auto-start rear camera + GPS + passive device orientation sensor on mount
  useEffect(() => {
    if (didAutoStartRef.current) return;
    didAutoStartRef.current = true;
    void startCamera(true);
    handleRequestGps(true);

    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission !== 'function') {
      setCompassActive(true);
    }
  }, [startCamera, handleRequestGps]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Zero-latency direct ref update on deviceorientation (no per-event React re-renders)
  useEffect(() => {
    if (!compassActive) return;

    const handleOrientation = (event: DeviceOrientationEvent) => {
      const iosHeading = (event as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      if (typeof iosHeading === 'number' && Number.isFinite(iosHeading)) {
        headingRef.current = wrapDeg360(iosHeading);
      } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
        headingRef.current = wrapDeg360(360 - event.alpha);
      }

      if (typeof event.beta === 'number' && Number.isFinite(event.beta)) {
        // Vertical tilt shifts underground horizon smoothly (-12% to +12%)
        const clampedBeta = Math.max(20, Math.min(95, event.beta));
        pitchOffsetRef.current = ((clampedBeta - 62) / 35) * 0.12;
      }

      const now = performance.now();
      if (now - lastUiSyncRef.current > 120) {
        lastUiSyncRef.current = now;
        setHeadingDeg(Math.round(headingRef.current));
      }
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => window.removeEventListener('deviceorientation', handleOrientation, true);
  }, [compassActive]);

  const toggleCompassSensor = async () => {
    if (compassActive) {
      setCompassActive(false);
      return;
    }
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      try {
        const perm = await DevOrient.requestPermission();
        if (perm === 'granted') {
          setCompassActive(true);
        } else {
          setCameraError('Compass orientation permission was declined.');
        }
      } catch {
        setCompassActive(true);
      }
    } else {
      setCompassActive(true);
    }
  };

  const snapToHeading = useCallback((deg: number, cardinal?: string) => {
    const wrapped = wrapDeg360(deg);
    headingRef.current = wrapped;
    setHeadingDeg(Math.round(wrapped));
    if (cardinal) {
      setSelectedCardinal(cardinal);
    } else {
      setSelectedCardinal(headingToCardinal(wrapped));
    }
  }, []);

  // Zero-Latency 60fps Canvas AR Camera Filter Loop
  useEffect(() => {
    let rafId = 0;

    const resizeCanvas = () => {
      const canvas = arCanvasRef.current;
      const box = viewportRef.current;
      if (!canvas || !box) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (w > 0 && h > 0 && (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr))) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    if (viewportRef.current) ro.observe(viewportRef.current);

    const drawFrame = () => {
      rafId = requestAnimationFrame(drawFrame);

      const canvas = arCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      if (width <= 0 || height <= 0) return;

      const heading = headingRef.current;
      const data = radarDataRef.current;
      const mode = filterTypeRef.current;
      const maxScore = maxScoreRef.current;

      // Move fallback horizon photo directly via transform (0ms CSS lag)
      if (horizonBgRef.current) {
        const offsetPct = (heading / 360) * 28;
        horizonBgRef.current.style.transform = `translate3d(-${offsetPct.toFixed(2)}%, 0, 0)`;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const sectors = data?.sectors ?? [];
      const centerSample = interpolateNasaAtAngle(sectors, heading, maxScore);
      const [cR, cG, cB] = sampleFilterRgb(centerSample.waterFinderScore, maxScore);

      // Update live top HUD readouts via DOM refs for 0ms latency while dragging/turning
      if (hudHeadingTextRef.current) {
        hudHeadingTextRef.current.textContent = `${String(Math.round(heading)).padStart(3, '0')}° ${headingToCardinal(heading)}`;
      }
      if (hudDepthTextRef.current) {
        hudDepthTextRef.current.textContent =
          data && sectors.length > 0
            ? `Moisture index ${centerSample.metric.moistureIndexPct}/100`
            : 'Moisture index unavailable';
      }
      if (hudTierBadgeRef.current) {
        if (data && sectors.length > 0) {
          hudTierBadgeRef.current.textContent = centerSample.metric.tierLabel.toUpperCase();
          hudTierBadgeRef.current.style.backgroundColor = centerSample.metric.hex;
          hudTierBadgeRef.current.style.color =
            centerSample.metric.tier === 'medium' ? '#0F172A' : '#FFFFFF';
        } else {
          hudTierBadgeRef.current.textContent = 'SCANNING';
          hudTierBadgeRef.current.style.backgroundColor = '#475569';
          hudTierBadgeRef.current.style.color = '#FFFFFF';
        }
      }
      if (hudVerdictTextRef.current && data && sectors.length > 0) {
        const bestDeg = data.waterFinderSummary.bestBearingDeg;
        const delta = normalizeAngleDelta(bestDeg, heading);
        if (Math.abs(delta) <= 22) {
          hudVerdictTextRef.current.textContent = `Aiming at ${centerSample.metric.tierLabel} zone (${centerSample.profileWetnessPct}% modelled soil-profile wetness)`;
        } else {
          const dirWord = delta > 0 ? 'RIGHT' : 'LEFT';
          hudVerdictTextRef.current.textContent = `${centerSample.metric.tierLabel} ahead (${centerSample.profileWetnessPct}%) · Turn ${dirWord} ${Math.abs(Math.round(delta))}° to ${data.waterFinderSummary.bestCardinal} for the highest modelled soil-moisture score`;
        }
      }
      if (!data || sectors.length === 0) {
        ctx.restore();
        return;
      }

      const fovDeg = 110;
      const horizonY = height * (0.46 + pitchOffsetRef.current);

      // 1. Camera Filter Lens Mode (full-frame color wash + subtle elevation iso-bands)
      if (mode === 'lens') {
        const lensGrad = ctx.createLinearGradient(0, 0, 0, height);
        lensGrad.addColorStop(0, `rgba(${cR}, ${cG}, ${cB}, 0.08)`);
        lensGrad.addColorStop(0.45, `rgba(${cR}, ${cG}, ${cB}, 0.22)`);
        lensGrad.addColorStop(1, `rgba(${cR}, ${cG}, ${cB}, 0.44)`);
        ctx.fillStyle = lensGrad;
        ctx.fillRect(0, 0, width, height);

        // Horizontal soil-moisture contours over lower camera ground
        ctx.lineWidth = 1.25;
        for (let i = 1; i <= 5; i++) {
          const y = horizonY + ((height - horizonY) * i) / 5.5;
          const angleLeft = heading - fovDeg * 0.45;
          const angleRight = heading + fovDeg * 0.45;
          ctx.beginPath();
          for (let step = 0; step <= 24; step++) {
            const frac = step / 24;
            const ang = angleLeft + (angleRight - angleLeft) * frac;
            const samp = interpolateNasaAtAngle(sectors, ang, maxScore);
            const wave = ((samp.waterFinderScore - 50) / 50) * 14 * (i / 5);
            const px = frac * width;
            const py = y - wave;
            if (step === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = `rgba(${cR}, ${cG}, ${cB}, 0.72)`;
          ctx.stroke();
        }
      }

      // 2. Soil-Moisture Wireframe + Subsurface Strata Filter (Default)
      if (mode === 'terrain') {
        const cols = 24;
        const rows = 8;
        const gridPts: { x: number; y: number; score: number; rgb: [number, number, number] }[][] =
          [];

        // Subtle atmospheric filter tint over ground half so real camera terrain shows through
        const groundWash = ctx.createLinearGradient(0, horizonY - 24, 0, height);
        groundWash.addColorStop(0, 'rgba(15, 23, 42, 0.02)');
        groundWash.addColorStop(0.3, `rgba(${cR}, ${cG}, ${cB}, 0.14)`);
        groundWash.addColorStop(1, `rgba(${cR}, ${cG}, ${cB}, 0.26)`);
        ctx.fillStyle = groundWash;
        ctx.fillRect(0, Math.max(0, horizonY - 24), width, height);

        // Pre-sample columns across camera FOV for instant wireframe build
        const colSamples = Array.from({ length: cols + 1 }, (_, c) => {
          const fracX = c / cols;
          const bearing = heading + (fracX - 0.5) * fovDeg;
          const samp = interpolateNasaAtAngle(sectors, bearing, maxScore);
          const rgb = sampleFilterRgb(samp.waterFinderScore, maxScore);
          return { fracX, bearing, samp, rgb };
        });

        for (let r = 0; r <= rows; r++) {
          const depthFrac = r / rows; // 0 = horizon far, 1 = foreground near camera
          const persp = Math.pow(depthFrac, 1.48);
          const baseY = horizonY + persp * (height - horizonY - 12);
          const rowArr: { x: number; y: number; score: number; rgb: [number, number, number] }[] =
            [];

          for (let c = 0; c <= cols; c++) {
            const cs = colSamples[c];
            // Perspective spread wider near bottom foreground
            const spread = 0.85 + persp * 0.42;
            const px = width * 0.5 + (cs.fracX - 0.5) * width * spread;

            // Terrain + modelled soil-moisture relief driven by real NASA elevation & water score
            const elevFactor = cs.samp.elevationM === null
              ? 0
              : Math.max(-18, Math.min(18, (cs.samp.elevationM - 250) / 35));
            const waterDip = ((cs.samp.waterFinderScore - 45) / 55) * 18;
            const microRidge =
              Math.sin(cs.bearing * 0.22 + depthFrac * 4.5) * 6 * (0.3 + persp * 0.7);
            const py = baseY - (elevFactor - waterDip + microRidge) * (0.35 + persp * 0.85);

            rowArr.push({ x: px, y: py, score: cs.samp.waterFinderScore, rgb: cs.rgb });
          }
          gridPts.push(rowArr);
        }

        // Fill translucent color terrain quads (Red = High Soil Moisture, Green = Elevated Modelled Soil Moisture, Yellow = Moderate Soil Moisture)
        for (let r = 0; r < rows; r++) {
          const alpha = 0.14 + (r / rows) * 0.24;
          for (let c = 0; c < cols; c++) {
            const p00 = gridPts[r][c];
            const p10 = gridPts[r][c + 1];
            const p11 = gridPts[r + 1][c + 1];
            const p01 = gridPts[r + 1][c];
            const [rC, gC, bC] = p00.rgb;

            ctx.beginPath();
            ctx.moveTo(p00.x, p00.y);
            ctx.lineTo(p10.x, p10.y);
            ctx.lineTo(p11.x, p11.y);
            ctx.lineTo(p01.x, p01.y);
            ctx.closePath();
            ctx.fillStyle = `rgba(${rC}, ${gC}, ${bC}, ${alpha.toFixed(2)})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(${rC}, ${gC}, ${bC}, ${(alpha + 0.28).toFixed(2)})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }

        // Glowing soil-moisture visualization ribbon at bottom cross-section
        const bottomRow = gridPts[rows];
        ctx.beginPath();
        bottomRow.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.strokeStyle = `rgba(${cR}, ${cG}, ${cB}, 0.95)`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

      // 3. Horizon Line + Zero-Latency Sector Markers (shown across all filter modes)
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width, horizonY);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw visible NASA land-water direction pins right on the horizon
      for (const sec of sectors) {
        const delta = normalizeAngleDelta(sec.bearingDeg, heading);
        if (Math.abs(delta) > fovDeg * 0.52) continue;

        const px = width * 0.5 + (delta / (fovDeg * 0.5)) * (width * 0.46);
        const band = computeWaterBandMetric({
          surfaceWetnessPct: sec.surfaceWetnessPct,
          rootWetnessPct: sec.rootWetnessPct,
          profileWetnessPct: sec.profileWetnessPct,
          riverDischargeM3s: sec.riverDischargeM3s,
          waterLevelState: sec.waterLevelState,
          waterFinderScore: sec.waterFinderScore,
          maxScoreInBasin: maxScore,
        });
        const isBest = data.waterFinderSummary.bestCardinal === sec.cardinal;
        const markerY = horizonY - 10;

        // Vertical visualization tether into the soil-moisture terrain mesh
        ctx.beginPath();
        ctx.moveTo(px, markerY + 8);
        ctx.lineTo(px, markerY + 42);
        ctx.strokeStyle = band.rgbaGlow;
        ctx.lineWidth = isBest ? 2.2 : 1.3;
        ctx.stroke();

        // Outer ring
        ctx.beginPath();
        ctx.arc(px, markerY, isBest ? 11 : 8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        ctx.fill();
        ctx.strokeStyle = band.hex;
        ctx.lineWidth = isBest ? 2.6 : 1.8;
        ctx.stroke();

        // Inner dot
        ctx.beginPath();
        ctx.arc(px, markerY, isBest ? 4.2 : 3, 0, Math.PI * 2);
        ctx.fillStyle = band.hex;
        ctx.fill();

        // Compact label pill above horizon
        const tag = `${sec.cardinal} · Index ${band.moistureIndexPct}/100`;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        const textW = ctx.measureText(tag).width;
        const boxW = textW + 14;
        const boxX = px - boxW / 2;
        const boxY = markerY - 34;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, 20, 5);
        ctx.fill();
        ctx.strokeStyle = band.hex;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, px, boxY + 10.5);
      }

      // Center camera aim reticle
      ctx.beginPath();
      ctx.arc(width * 0.5, horizonY, 16, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${cR}, ${cG}, ${cB}, 0.9)`;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(width * 0.5, horizonY, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      ctx.restore();
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLat = Number(manualLat);
    const parsedLng = Number(manualLng);
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < -85 ||
      parsedLat > 85 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setGpsError('Enter valid coordinates: latitude -85 to 85, longitude -180 to 180.');
      return;
    }
    setGpsError(null);
    onChangeCoordinates(
      parsedLat,
      parsedLng,
      `Custom Sector (${parsedLat.toFixed(2)}, ${parsedLng.toFixed(2)})`
    );
  };

  const handleFindNearbyWater = useCallback(async () => {
    setNearbyLoading(true);
    setNearbyError(null);
    if (demoMode) {
      setNearbyWater(buildDemoNearbyWater(activeLat, activeLng));
      setNearbyLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/watershed/nearby-water', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat: activeLat, lng: activeLng }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not locate nearby water sources.');
      }
      setNearbyWater(data as NearbyWaterResponse);
    } catch (err) {
      setNearbyError(
        err instanceof Error ? err.message : 'Unable to locate nearby water sources.'
      );
    } finally {
      setNearbyLoading(false);
    }
  }, [activeLat, activeLng, demoMode]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartRef.current = { x: e.clientX, heading: headingRef.current };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const nextHeading = wrapDeg360(dragStartRef.current.heading - dx * 0.35);
    headingRef.current = nextHeading;
  };

  const handlePointerUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    const rounded = Math.round(headingRef.current);
    setHeadingDeg(rounded);
    setSelectedCardinal(headingToCardinal(rounded));
  };

  const handleCaptureFrame = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const nasaSummary = radarData
      ? `NASA Modelled Soil-Profile Moisture ${radarData.center.profileWetnessPct}%, Root-Zone ${radarData.center.rootWetnessPct}%, Best Water Vector ${radarData.waterFinderSummary.bestCardinal} (${radarData.waterFinderSummary.bestProfileWetnessPct}%)`
      : 'NASA telemetry pending';

    if (cameraActive && videoRef.current && videoRef.current.readyState >= 2) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      onCaptureToLab(canvas.toDataURL('image/jpeg', 0.88), nasaSummary, activeLocationLabel);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onCaptureToLab(canvas.toDataURL('image/jpeg', 0.88), nasaSummary, activeLocationLabel);
    };
    img.onerror = () => {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      onCaptureToLab(canvas.toDataURL('image/jpeg', 0.85), nasaSummary, activeLocationLabel);
    };
    img.src = AR_HORIZON_IMAGE;
  };

  const selectedSector: NasaSectorNode | null = useMemo(() => {
    if (!radarData || radarData.sectors.length === 0) return null;
    return (
      radarData.sectors.find((s) => s.cardinal === selectedCardinal) || radarData.sectors[0]
    );
  }, [radarData, selectedCardinal]);

  const centerDepth = useMemo(() => {
    if (!radarData || radarData.sectors.length === 0) return null;
    return computeWaterBandMetric({
      surfaceWetnessPct: radarData.center.surfaceWetnessPct,
      rootWetnessPct: radarData.center.rootWetnessPct,
      profileWetnessPct: radarData.center.profileWetnessPct,
      riverDischargeM3s: radarData.center.riverDischargeM3s,
      waterLevelState: radarData.center.waterLevelState,
      maxScoreInBasin,
    });
  }, [radarData, maxScoreInBasin]);

  const selectedDepth = useMemo(() => {
    if (!selectedSector) return null;
    return computeWaterBandMetric({
      surfaceWetnessPct: selectedSector.surfaceWetnessPct,
      rootWetnessPct: selectedSector.rootWetnessPct,
      profileWetnessPct: selectedSector.profileWetnessPct,
      riverDischargeM3s: selectedSector.riverDischargeM3s,
      waterLevelState: selectedSector.waterLevelState,
      waterFinderScore: selectedSector.waterFinderScore,
      maxScoreInBasin,
    });
  }, [selectedSector, maxScoreInBasin]);

  const sectorBands = useMemo(() => {
    return (radarData?.sectors ?? []).map((sec) => ({
      sector: sec,
      metric: computeWaterBandMetric({
        surfaceWetnessPct: sec.surfaceWetnessPct,
        rootWetnessPct: sec.rootWetnessPct,
        profileWetnessPct: sec.profileWetnessPct,
        riverDischargeM3s: sec.riverDischargeM3s,
        waterLevelState: sec.waterLevelState,
        waterFinderScore: sec.waterFinderScore,
        maxScoreInBasin,
      }),
    }));
  }, [radarData, maxScoreInBasin]);

  const moreWaterZones = useMemo(
    () => sectorBands.filter((b) => b.metric.tier === 'more_water').map((b) => b.sector),
    [sectorBands]
  );
  const mediumZones = useMemo(
    () => sectorBands.filter((b) => b.metric.tier === 'medium').map((b) => b.sector),
    [sectorBands]
  );

  return (
    <section className="space-y-6">
      {/* Header & Live GPS/Camera Controls */}
      <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono text-[#475569]">
              UN SDG 6.1 &amp; 6.4 · Real-Time NASA Land Water Filter · Zero-Latency Camera AR
            </p>
            <h1 className="text-2xl sm:text-3xl font-serif font-semibold text-[#0F172A]">
              AR Soil-Moisture Visualization &amp; Camera Filter
            </h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              Point your camera or pan across the landscape to view real NASA subsurface land
              moisture rendered directly underground:{' '}
              <strong className="text-red-700">Red = High Soil Moisture</strong>,{' '}
              <strong className="text-green-700">Green = Elevated Modelled Soil Moisture</strong>,{' '}
              <strong className="text-amber-700">Yellow = Moderate Soil Moisture</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRetryFetch(true)}
              disabled={radarLoading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#10291a] text-[#c6f35c] rounded-lg hover:bg-[#193d27] disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${radarLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{radarLoading ? 'Syncing NASA…' : 'Sync Real NASA Data'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleRequestGps(false)}
              disabled={gpsLoading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0369A1] text-white rounded-lg hover:bg-[#075985] disabled:opacity-60 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {gpsLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Lock My GPS</span>
            </button>

            <button
              type="button"
              onClick={() => (cameraActive ? stopCamera() : void startCamera(false))}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                cameraActive
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#0F172A] border-[#D8E0E8] hover:bg-[#EEF2F6]'
              }`}
            >
              {cameraActive ? (
                <>
                  <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stop Camera</span>
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Start Live Camera</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={toggleCompassSensor}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                compassActive
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-[#0F172A] border-[#D8E0E8] hover:bg-[#EEF2F6]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{compassActive ? 'Compass Live' : 'Compass Sensor'}</span>
            </button>
          </div>
        </div>

        {/* Live NASA Free Open API Sync Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[11px] font-mono text-[#475569] pt-3 border-t border-[#E2E8F0]">
          <span>
            Feed:{' '}
            <strong className="text-[#0F172A] font-medium">
              {demoMode ? 'Demo Synthetic Hydrology' : 'NASA POWER Land Hydrology'}
            </strong>{' '}
            {demoMode
              ? '(locally generated sample values)'
              : '(GWETTOP / GWETROOT / GWETPROF / PRECTOTCORR / T2M / RH2M)'}
          </span>
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            {radarData ? (
              <>
                <span>
                  Obs {radarData.observationWindow.latestDate.slice(0, 4)}-
                  {radarData.observationWindow.latestDate.slice(4, 6)}-
                  {radarData.observationWindow.latestDate.slice(6, 8)}
                </span>
                {radarData.center.airTempC !== null && radarData.center.airTempC !== undefined && (
                  <span>Air {radarData.center.airTempC}°C</span>
                )}
                {radarData.center.relHumidityPct !== null &&
                  radarData.center.relHumidityPct !== undefined && (
                    <span>RH {radarData.center.relHumidityPct}%</span>
                  )}
                {radarData.syncedAtIso && (
                  <span className="text-[#0F766E]">
                    Synced {new Date(radarData.syncedAtIso).toLocaleTimeString()}
                  </span>
                )}
              </>
            ) : (
              <span>Waiting for NASA POWER query…</span>
            )}
          </div>
        </div>

        {/* Presets & Manual Coordinate Entry */}
        <div className="pt-4 border-t border-[#E2E8F0] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 flex-wrap">
            {LOCATION_PRESETS.map((preset) => {
              const isSelected =
                Math.abs(preset.lat - activeLat) < 0.02 &&
                Math.abs(preset.lng - activeLng) < 0.02;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangeCoordinates(preset.lat, preset.lng, preset.name)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#EEF2F6] text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleManualSubmit} className="flex items-center gap-2 shrink-0">
            <label className="text-xs font-mono text-[#475569]" htmlFor="ar-lat-input">
              Lat
            </label>
            <input
              id="ar-lat-input"
              type="text"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#F7F9FB] border border-[#D8E0E8] rounded-md focus:outline-2 focus:outline-[#0369A1]"
            />
            <label className="text-xs font-mono text-[#475569]" htmlFor="ar-lng-input">
              Lng
            </label>
            <input
              id="ar-lng-input"
              type="text"
              value={manualLng}
              onChange={(e) => setManualLng(e.target.value)}
              className="w-24 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#F7F9FB] border border-[#D8E0E8] rounded-md focus:outline-2 focus:outline-[#0369A1]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#D8E0E8] rounded-md hover:bg-[#EEF2F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Scan Point
            </button>
          </form>
        </div>

        {(gpsError || cameraError) && (
          <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2">
            {gpsError || cameraError}
          </div>
        )}
      </div>

      {/* Main Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Zero-Latency Camera AR Filter Viewport */}
        <div className="lg:col-span-8 flex flex-col bg-[#0F172A] border border-[#D8E0E8] rounded-xl overflow-hidden">
          <div
            ref={viewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative h-[540px] sm:h-[580px] select-none overflow-hidden cursor-grab active:cursor-grabbing touch-pan-y"
          >
            {cameraActive ? (
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={{ transform: 'translateZ(0)' }}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 overflow-hidden">
                <img
                  ref={horizonBgRef}
                  src={AR_HORIZON_IMAGE}
                  alt="Field survey watershed horizon backdrop"
                  referrerPolicy="no-referrer"
                  style={{ transform: 'translate3d(0, 0, 0)' }}
                  className="w-[140%] max-w-none h-full object-cover will-change-transform"
                />
              </div>
            )}

            {/* 60fps Hardware Canvas AR Soil-Moisture & Color Filter */}
            <canvas
              ref={arCanvasRef}
              aria-label="NASA soil-moisture visualization AR camera filter"
              className="absolute inset-0 w-full h-full pointer-events-none z-[4]"
            />

            {/* Minimal Top AR Compass + Instant Water Verdict Strip */}
            <div className="relative z-10 px-4 py-2.5 bg-slate-950/70 border-b border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  ref={hudTierBadgeRef}
                  className="px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wide shrink-0 bg-green-500 text-white"
                >
                  {centerDepth ? centerDepth.tierLabel.toUpperCase() : 'SCANNING'}
                </span>
                <span ref={hudVerdictTextRef} className="truncate font-medium text-slate-100">
                  {radarData
                    ? `Highest modelled soil moisture in ${radarData.waterFinderSummary.bestCardinal} (${radarData.waterFinderSummary.bestProfileWetnessPct}%)`
                    : 'Loading NASA land hydrology…'}
                </span>
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                <span ref={hudHeadingTextRef} className="tabular-nums text-sky-300 font-semibold">
                  {String(headingDeg).padStart(3, '0')}° {headingToCardinal(headingDeg)}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-200">
                  {cameraActive ? 'LIVE CAMERA AR' : 'OPTICAL AR'}
                </span>
              </div>
            </div>

            {radarLoading && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/55">
                <div className="bg-slate-900/95 border border-white/20 rounded-xl px-5 py-4 flex items-center gap-3 text-white text-sm">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                  <span>Syncing NASA land soil-moisture data…</span>
                </div>
              </div>
            )}

            {!radarLoading && radarError && (
              <div className="absolute inset-0 z-20 flex items-center justify-center p-6 bg-slate-950/75">
                <div className="max-w-md bg-slate-900 border border-amber-400/50 rounded-xl p-5 text-white space-y-3">
                  <p className="text-xs font-mono text-amber-300">NASA Hydrology Notice</p>
                  <p className="text-sm leading-relaxed text-slate-200">{radarError}</p>
                  <button
                    type="button"
                    onClick={() => onRetryFetch(true)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#0369A1] text-white rounded-lg hover:bg-[#075985] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry NASA Query</span>
                  </button>
                </div>
              </div>
            )}

            {/* Compact Bottom Camera Filter Switcher + Strata Readout + Capture */}
            <div className="absolute inset-x-0 bottom-0 z-10 px-4 py-3 bg-slate-950/80 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                <div>
                  <span className="text-slate-400 font-mono block text-[10px]">DEPTH AHEAD</span>
                  <span
                    ref={hudDepthTextRef}
                    className="font-mono font-semibold tabular-nums text-white"
                  >
                    {centerDepth ? `${centerDepth.moistureIndexPct}/100` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-mono block text-[10px]">DEEP LAND</span>
                  <span className="font-mono font-semibold tabular-nums text-white">
                    {radarData ? `${radarData.center.profileWetnessPct}%` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-mono block text-[10px]">SURFACE</span>
                  <span className="font-mono font-semibold tabular-nums text-white">
                    {radarData ? `${radarData.center.surfaceWetnessPct}%` : '—'}
                  </span>
                </div>

                {/* Camera Filter Mode Selector */}
                <div
                  className="flex items-center gap-1 p-0.5 bg-slate-900/90 border border-white/15 rounded-lg"
                  role="group"
                  aria-label="AR camera filter mode"
                >
                  {(
                    [
                      { id: 'terrain', label: 'Soil-Moisture' },
                      { id: 'lens', label: 'Soil-Moisture Filter' },
                      { id: 'horizon', label: 'Horizon Only' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setFilterType(mode.id)}
                      className={`px-2.5 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        filterType === mode.id
                          ? 'bg-white text-[#0F172A] font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!cameraActive && (
                  <button
                    type="button"
                    onClick={() => void startCamera(false)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0369A1] text-white rounded-lg hover:bg-[#075985] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open Camera</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCaptureFrame}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium bg-white text-[#0F172A] rounded-lg hover:bg-sky-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ScanEye className="w-3.5 h-3.5 text-[#0369A1]" aria-hidden="true" />
                  <span>Capture to Lab</span>
                </button>
              </div>
            </div>
          </div>

          {/* 3-Color Soil-Moisture Legend (Red = High Soil Moisture, Green = Elevated Modelled Soil Moisture, Yellow = Moderate Soil Moisture) */}
          <div className="bg-white border-t border-[#D8E0E8] px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-[11px] font-mono text-[#475569]">
            <span className="font-medium text-[#0F172A]">Soil-Moisture Filter Key:</span>
            <div className="flex flex-wrap items-center gap-5">
              <span className="inline-flex items-center gap-2 text-red-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EF4444] inline-block" />
                Red = Higher Modelled Soil Moisture
              </span>
              <span className="inline-flex items-center gap-2 text-green-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#22C55E] inline-block" />
                Green = Elevated Modelled Soil Moisture
              </span>
              <span className="inline-flex items-center gap-2 text-amber-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EAB308] inline-block" />
                Yellow = Moderate Soil Moisture
              </span>
            </div>
          </div>

          {/* Zero-Latency 360° Pan Bar */}
          <div className="bg-white border-t border-[#E2E8F0] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1">
              <Navigation className="w-4 h-4 text-[#0369A1] shrink-0" aria-hidden="true" />
              <label
                htmlFor="ar-azimuth-slider"
                className="text-xs font-medium text-[#0F172A] whitespace-nowrap"
              >
                Pan 360° Terrain
              </label>
              <input
                id="ar-azimuth-slider"
                type="range"
                min={0}
                max={359}
                value={headingDeg}
                onChange={(e) => snapToHeading(Number(e.target.value))}
                className="flex-1 accent-[#0369A1] cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums text-[#475569] w-11 text-right">
                {headingDeg}°
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(['N', 'E', 'S', 'W'] as const).map((card, idx) => (
                <button
                  key={card}
                  type="button"
                  onClick={() => snapToHeading(idx * 90, card)}
                  className="px-2.5 py-1 text-xs font-mono bg-[#EEF2F6] text-[#0F172A] rounded hover:bg-[#DCE4EE] transition-colors cursor-pointer"
                >
                  {card}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Scientific Telemetry, Water Verdict & Interactive Compass Distribution */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* Where Water Can Be Found — Local Verdict + Nearby Physical Sources */}
          <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-mono text-[#475569]">
                  NASA SOIL-MOISTURE &amp; DRAINAGE INDICATORS
                </p>
                <h2 className="text-lg font-serif font-semibold text-[#0F172A] mt-0.5">
                  Where Water Can Be Found
                </h2>
              </div>
              <Layers className="w-4 h-4 text-[#0369A1] shrink-0 mt-1" aria-hidden="true" />
            </div>

            {radarData ? (
              <p className="text-xs text-[#334155] leading-relaxed bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg p-3">
                {radarData.waterFinderSummary.localGroundwaterVerdict}
              </p>
            ) : (
              <p className="text-xs text-[#475569]">Loading NASA subsurface verdict...</p>
            )}

            <button
              type="button"
              onClick={() => void handleFindNearbyWater()}
              disabled={nearbyLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {nearbyLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Waves className="w-3.5 h-3.5" />
              )}
              <span>Find Nearest Rivers, Wells &amp; Taps Here</span>
            </button>

            {nearbyError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                {nearbyError}
              </div>
            )}

            {nearbyWater && (
              <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
                <p className="text-xs text-[#0F172A] leading-relaxed whitespace-pre-line">
                  {nearbyWater.summaryText}
                </p>
                {nearbyWater.places.length > 0 && (
                  <ul className="space-y-1.5">
                    {nearbyWater.places.map((pl, idx) => (
                      <li key={idx}>
                        <a
                          href={pl.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md bg-[#F7F9FB] border border-[#E2E8F0] hover:border-[#0369A1] text-xs text-[#0369A1]"
                        >
                          <span className="truncate">{pl.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Interactive 360° Compass Moisture Distribution */}
          <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-mono text-[#475569]">
                  INTERACTIVE 360° NASA LAYER ROSE
                </p>
                <h3 className="text-base font-semibold text-[#0F172A] mt-0.5">
                  Compass Moisture Distribution
                </h3>
              </div>

              <div
                className="flex items-center gap-1 p-0.5 bg-[#EEF2F6] rounded-lg"
                role="group"
                aria-label="Compass radar layer mode"
              >
                {(
                  [
                    { id: 'profile', label: 'Deep' },
                    { id: 'root', label: 'Root' },
                    { id: 'surface', label: 'Surface' },
                    { id: 'depth', label: 'Depth m' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setCompassLayerMode(mode.id)}
                    className={`px-2 py-1 text-[10px] font-mono rounded-md transition-colors cursor-pointer ${
                      compassLayerMode === mode.id
                        ? 'bg-[#0F172A] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const activeEntry =
                sectorBands.find((b) => b.sector.cardinal === hoveredCardinal) ||
                sectorBands.find((b) => b.sector.cardinal === selectedSector?.cardinal) ||
                sectorBands[0];

              const getSectorValue = (sec: NasaSectorNode, dm: WaterBandMetric) => {
                if (compassLayerMode === 'surface') return sec.surfaceWetnessPct;
                if (compassLayerMode === 'root') return sec.rootWetnessPct;
                if (compassLayerMode === 'depth') {
                  return dm.moistureIndexPct;
                }
                return sec.profileWetnessPct;
              };

              const polygonPoints = sectorBands
                .map(({ sector, metric }) => {
                  const val = getSectorValue(sector, metric);
                  const r = 34 + (val / 100) * 72;
                  const rad = ((sector.bearingDeg - 90) * Math.PI) / 180;
                  return `${(140 + r * Math.cos(rad)).toFixed(1)},${(140 + r * Math.sin(rad)).toFixed(1)}`;
                })
                .join(' ');

              return (
                <>
                  <div className="flex items-center justify-center">
                    <svg
                      viewBox="0 0 280 280"
                      className="w-64 h-64 select-none"
                      role="img"
                      aria-label="Interactive 360 degree NASA water moisture and depth compass rose"
                    >
                      <circle
                        cx="140"
                        cy="140"
                        r="108"
                        fill="#F7F9FB"
                        stroke="#D8E0E8"
                        strokeWidth="1"
                      />
                      <circle
                        cx="140"
                        cy="140"
                        r="82"
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx="140"
                        cy="140"
                        r="58"
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      <circle cx="140" cy="140" r="34" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />

                      {sectorBands.map(({ sector, metric }) => {
                        const val = getSectorValue(sector, metric);
                        const outerR = 34 + (val / 100) * 72;
                        const a1 = ((sector.bearingDeg - 22.5 - 90) * Math.PI) / 180;
                        const a2 = ((sector.bearingDeg + 22.5 - 90) * Math.PI) / 180;
                        const x1i = 140 + 34 * Math.cos(a1);
                        const y1i = 140 + 34 * Math.sin(a1);
                        const x1o = 140 + outerR * Math.cos(a1);
                        const y1o = 140 + outerR * Math.sin(a1);
                        const x2o = 140 + outerR * Math.cos(a2);
                        const y2o = 140 + outerR * Math.sin(a2);
                        const x2i = 140 + 34 * Math.cos(a2);
                        const y2i = 140 + 34 * Math.sin(a2);
                        const isActive =
                          (hoveredCardinal || selectedSector?.cardinal) === sector.cardinal;

                        return (
                          <path
                            key={`wedge-${sector.cardinal}`}
                            d={`M ${x1i.toFixed(1)} ${y1i.toFixed(1)} L ${x1o.toFixed(1)} ${y1o.toFixed(1)} A ${outerR.toFixed(1)} ${outerR.toFixed(1)} 0 0 1 ${x2o.toFixed(1)} ${y2o.toFixed(1)} L ${x2i.toFixed(1)} ${y2i.toFixed(1)} A 34 34 0 0 0 ${x1i.toFixed(1)} ${y1i.toFixed(1)} Z`}
                            fill={metric.hex}
                            fillOpacity={isActive ? 0.44 : 0.18}
                            stroke={metric.hex}
                            strokeWidth={isActive ? 1.8 : 0.8}
                            strokeOpacity={isActive ? 0.95 : 0.48}
                            className="cursor-pointer transition-opacity duration-150"
                            onMouseEnter={() => setHoveredCardinal(sector.cardinal)}
                            onMouseLeave={() => setHoveredCardinal(null)}
                            onClick={() => snapToHeading(sector.bearingDeg, sector.cardinal)}
                          />
                        );
                      })}

                      {sectorBands.length > 0 && (
                        <polygon
                          points={polygonPoints}
                          fill="rgba(16, 41, 26, 0.07)"
                          stroke="#0F172A"
                          strokeWidth="1.25"
                          pointerEvents="none"
                        />
                      )}

                      <path
                        d={(() => {
                          const rad1 = ((headingDeg - 30 - 90) * Math.PI) / 180;
                          const rad2 = ((headingDeg + 30 - 90) * Math.PI) / 180;
                          const x1 = 140 + 108 * Math.cos(rad1);
                          const y1 = 140 + 108 * Math.sin(rad1);
                          const x2 = 140 + 108 * Math.cos(rad2);
                          const y2 = 140 + 108 * Math.sin(rad2);
                          return `M 140 140 L ${x1.toFixed(1)} ${y1.toFixed(1)} A 108 108 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
                        })()}
                        fill="rgba(16, 41, 26, 0.08)"
                        stroke="rgba(16, 41, 26, 0.25)"
                        strokeWidth="1"
                        strokeDasharray="3 2"
                        pointerEvents="none"
                      />

                      {sectorBands.map(({ sector, metric }) => {
                        const val = getSectorValue(sector, metric);
                        const distR = 34 + (val / 100) * 72;
                        const angleRad = ((sector.bearingDeg - 90) * Math.PI) / 180;
                        const cx = 140 + distR * Math.cos(angleRad);
                        const cy = 140 + distR * Math.sin(angleRad);
                        const lx = 140 + 123 * Math.cos(angleRad);
                        const ly = 140 + 123 * Math.sin(angleRad);
                        const isActive =
                          (hoveredCardinal || selectedSector?.cardinal) === sector.cardinal;

                        return (
                          <g
                            key={sector.cardinal}
                            onMouseEnter={() => setHoveredCardinal(sector.cardinal)}
                            onMouseLeave={() => setHoveredCardinal(null)}
                            onClick={() => snapToHeading(sector.bearingDeg, sector.cardinal)}
                            className="cursor-pointer"
                          >
                            <circle
                              cx={cx}
                              cy={cy}
                              r={isActive ? 6.5 : 4.5}
                              fill={metric.hex}
                              stroke="#FFFFFF"
                              strokeWidth="1.5"
                            />
                            <text
                              x={lx}
                              y={ly + 3.5}
                              textAnchor="middle"
                              className={`text-[10px] font-mono font-semibold ${
                                isActive ? 'fill-[#0F172A]' : 'fill-[#475569]'
                              }`}
                            >
                              {sector.cardinal}
                            </text>
                          </g>
                        );
                      })}

                      <circle cx="140" cy="140" r="32" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
                      {activeEntry ? (
                        <>
                          <text
                            x="140"
                            y="132"
                            textAnchor="middle"
                            className="fill-[#475569] text-[9px] font-mono font-semibold"
                          >
                            {activeEntry.sector.cardinal} · {activeEntry.sector.bearingDeg}°
                          </text>
                          <text
                            x="140"
                            y="147"
                            textAnchor="middle"
                            className="fill-[#0F172A] text-[13px] font-mono font-semibold"
                          >
                            {compassLayerMode === 'depth'
                              ? `Index ${activeEntry.metric.moistureIndexPct}/100`
                              : `${getSectorValue(activeEntry.sector, activeEntry.metric)}%`}
                          </text>
                          <text
                            x="140"
                            y="158"
                            textAnchor="middle"
                            fill={activeEntry.metric.hex}
                            className="text-[7.5px] font-mono font-semibold"
                          >
                            {activeEntry.metric.tierLabel.toUpperCase()}
                          </text>
                        </>
                      ) : (
                        <text
                          x="140"
                          y="144"
                          textAnchor="middle"
                          className="fill-[#475569] text-[10px] font-mono"
                        >
                          GPS
                        </text>
                      )}
                    </svg>
                  </div>

                  {sectorBands.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[#E2E8F0]">
                      {sectorBands.map(({ sector, metric }) => {
                        const val =
                          compassLayerMode === 'surface'
                            ? sector.surfaceWetnessPct
                            : compassLayerMode === 'root'
                              ? sector.rootWetnessPct
                              : sector.profileWetnessPct;
                        const isSelected = selectedSector?.cardinal === sector.cardinal;

                        return (
                          <button
                            key={`bar-${sector.cardinal}`}
                            type="button"
                            onMouseEnter={() => setHoveredCardinal(sector.cardinal)}
                            onMouseLeave={() => setHoveredCardinal(null)}
                            onClick={() => snapToHeading(sector.bearingDeg, sector.cardinal)}
                            className={`w-full flex items-center gap-2.5 px-2 py-1 rounded-md text-left text-[11px] font-mono transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#EEF2F6] ring-1 ring-[#0F172A]/25'
                                : 'hover:bg-[#F7F9FB]'
                            }`}
                          >
                            <span className="w-6 font-semibold text-[#0F172A]">
                              {sector.cardinal}
                            </span>
                            <div className="flex-1 h-2 bg-[#E2E8F0] rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-150"
                                style={{
                                  width: `${val}%`,
                                  backgroundColor: metric.hex,
                                }}
                              />
                            </div>
                            <span className="w-9 text-right tabular-nums text-[#0F172A]">
                              {val}%
                            </span>
                            <span className={`w-14 text-right tabular-nums ${metric.lightTextClass}`}>
                              Index {metric.moistureIndexPct}/100
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E2E8F0]">
                    <div className="bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg p-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-red-700">
                        <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>High Soil Moisture (Red)</span>
                      </div>
                      <p className="text-sm font-mono font-semibold tabular-nums text-[#0F172A] mt-1">
                        {moreWaterZones.length > 0
                          ? moreWaterZones.map((z) => z.cardinal).join(', ')
                          : 'None nearby'}
                      </p>
                    </div>
                    <div className="bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg p-2.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
                        <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Medium (Yellow)</span>
                      </div>
                      <p className="text-sm font-mono font-semibold tabular-nums text-[#0F172A] mt-1">
                        {mediumZones.length > 0
                          ? mediumZones.map((z) => z.cardinal).join(', ')
                          : 'None nearby'}
                      </p>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Focused Bearing Details */}
          {selectedSector && selectedDepth && (
            <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-[#475569]">
                    SECTOR {selectedSector.cardinal} ({selectedSector.bearingDeg}°) ·{' '}
                    {selectedDepth.symbol} {selectedDepth.tierLabel}
                  </p>
                  <h3 className="text-sm font-semibold text-[#0F172A] mt-0.5">
                    {selectedDepth.tier === 'more_water'
                      ? 'Highest Modelled Soil-Moisture Zone'
                      : selectedDepth.tier === 'high_water'
                        ? 'Elevated Modelled Soil Moisture'
                        : 'Moderate Land Moisture Zone'}
                  </h3>
                </div>
                <span className={`text-xs font-mono font-semibold ${selectedDepth.lightTextClass}`}>
                  Relative index {selectedDepth.moistureIndexPct}/100
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg p-2.5">
                <div>
                  <span className="block text-[10px] font-mono text-[#475569]">NASA INDEX</span>
                  <span className="text-sm font-mono font-semibold tabular-nums text-[#0F172A]">
                    {selectedDepth.moistureIndexPct}%
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-mono text-[#475569]">ELEV</span>
                  <span className="text-sm font-mono font-semibold tabular-nums text-[#0F172A]">
                    {selectedSector.elevationM !== null ? `${selectedSector.elevationM} m` : '—'}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-mono text-[#475569]">RUNOFF</span>
                  <span className="text-sm font-mono font-semibold tabular-nums text-[#0F172A]">
                    {selectedSector.riverDischargeM3s !== null
                      ? `${selectedSector.riverDischargeM3s} mÂ³/s`
                      : '—'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Droplets className="w-3.5 h-3.5 text-[#0369A1]" aria-hidden="true" />
                  {selectedSector.lat.toFixed(3)}°, {selectedSector.lng.toFixed(3)}°
                </span>
                <span className="font-mono tabular-nums">{selectedSector.distanceKm} km away</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
