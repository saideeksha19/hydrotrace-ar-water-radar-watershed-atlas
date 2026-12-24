import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { NasaWaterRadarData, WorkspaceTab } from '../types/hydro';

const VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261106_025717_906b686d-9a9a-4dea-bab4-ae2454f8390e.mp4';
const HERO_STILL_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261106_031618_8ce6dca1-972d-429d-8d13-bf0691c37848.png&w=2400&q=88';
const CUTOUT_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261106_031657_baaa3380-5ece-482a-a623-a1838fd7653c.png&w=2400&q=90';
const ROCK_SHEET_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261106_025635_82593f6a-1cf7-41c1-94ac-96fb89ebfd1a.png&w=2400&q=85';

const FOG_F1_SVG = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='700' height='460'><filter id='f1'><feTurbulence type='fractalNoise' baseFrequency='0.006 0.014' numOctaves='3' seed='4'/><feColorMatrix values='0 0 0 0 0.74 0 0 0 0 0.78 0 0 0 0 0.79 1.4 0 0 0 -0.7'/></filter><rect width='100%25' height='100%25' filter='url(%23f1)'/></svg>")`;
const FOG_F2_SVG = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='700' height='460'><filter id='f2'><feTurbulence type='fractalNoise' baseFrequency='0.004 0.009' numOctaves='4' seed='11'/><feColorMatrix values='0 0 0 0 0.9 0 0 0 0 0.92 0 0 0 0 0.92 1.6 0 0 0 -0.55'/></filter><rect width='100%25' height='100%25' filter='url(%23f2)'/></svg>")`;

const VISION_LINES = [
  ['From', 'Hidden', 'Aquifers'],
  ['to', 'Verified,'],
  ['Actionable', 'Water', 'Data'],
];

const ACCOUNTING_WORDS =
  'Our watershed intelligence translates NASA satellite soil moisture, river runoff, and field diagnostics into verifiable clean-water metrics — so communities can locate safe reserves, not guess.'.split(
    ' '
  );

const STATION_FEATURES = [
  { idx: '01', label: 'NASA MERRA-2 ground-layer AR radar', tab: 'radar' as WorkspaceTab },
  { idx: '02', label: 'Depth-to-water color sprite mapping', tab: 'radar' as WorkspaceTab },
  { idx: '03', label: 'Multimodal turbidity & leak vision lab', tab: 'lab' as WorkspaceTab },
  { idx: '04', label: '5-stage WHO potable treatment simulator', tab: 'simulator' as WorkspaceTab },
  { idx: '05', label: 'Live Firestore & Google Maps watershed ledger', tab: 'map' as WorkspaceTab },
];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function seg(p: number, a: number, b: number): number {
  return clamp01((p - a) / (b - a));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function formatCoord(val: number, posChar: string, negChar: string): string {
  const dir = val >= 0 ? posChar : negChar;
  return `${Math.abs(val).toFixed(4)}° ${dir}`;
}

interface ScrollStoryLandingProps {
  activeLat: number;
  activeLng: number;
  activeLocationLabel: string;
  radarData: NasaWaterRadarData | null;
  onSelectWorkspace: (tab: WorkspaceTab) => void;
  children: React.ReactNode;
}

export const ScrollStoryLanding: React.FC<ScrollStoryLandingProps> = ({
  activeLat,
  activeLng,
  activeLocationLabel,
  radarData,
  onSelectWorkspace,
  children,
}) => {
  const [navScrolled, setNavScrolled] = useState(false);
  const [activeHotspot, setActiveHotspot] = useState<number | null>(1);
  const [activeFeature, setActiveFeature] = useState<number>(0);
  const [cutoutReady, setCutoutReady] = useState(false);
  const [statsVisible, setStatsVisible] = useState(false);
  const [statCounts, setStatCounts] = useState([0, 0, 0, 0]);

  const storyRef = useRef<HTMLDivElement | null>(null);
  const camRef = useRef<HTMLDivElement | null>(null);
  const camFRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plateRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fogRef = useRef<HTMLDivElement | null>(null);
  const progBarRef = useRef<HTMLDivElement | null>(null);

  const rock1Ref = useRef<HTMLDivElement | null>(null);
  const rock3Ref = useRef<HTMLDivElement | null>(null);

  const l0Ref = useRef<HTMLDivElement | null>(null);
  const l1Ref = useRef<HTMLDivElement | null>(null);
  const l2Ref = useRef<HTMLDivElement | null>(null);
  const l3Ref = useRef<HTMLDivElement | null>(null);
  const l4Ref = useRef<HTMLDivElement | null>(null);

  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const heroH1Ref = useRef<HTMLHeadingElement | null>(null);
  const heroSpanRef = useRef<HTMLSpanElement | null>(null);

  const visionChipRef = useRef<HTMLSpanElement | null>(null);
  const visionSubRef = useRef<HTMLParagraphElement | null>(null);
  const visionWordRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const acctWordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const hotspotRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const credRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const cardNumRef = useRef<HTMLSpanElement | null>(null);
  const sparkPolyRef = useRef<SVGPolylineElement | null>(null);
  const featRowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const solutionsRef = useRef<HTMLElement | null>(null);
  const cardTiltRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const targetMoisture = radarData?.center.profileWetnessPct ?? 68;
  const targetMoistureRef = useRef(targetMoisture);
  targetMoistureRef.current = targetMoisture;

  const cutoutReadyRef = useRef(cutoutReady);
  cutoutReadyRef.current = cutoutReady;

  const sparklineCoords = useMemo(() => {
    const pts = radarData?.center.trend7d;
    if (!pts || pts.length < 2) {
      return {
        points: '0,60 30,55 60,57 90,44 120,46 150,30 180,24 214,10',
        dots: [
          { x: 90, y: 44, lime: false },
          { x: 150, y: 30, lime: false },
          { x: 214, y: 10, lime: true },
        ],
      };
    }
    const vals = pts.map((p) => p.wetnessPct);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(4, maxV - minV);
    const coords = pts.map((pt, i) => {
      const x = Math.round((i / Math.max(1, pts.length - 1)) * 214);
      const y = Math.round(58 - ((pt.wetnessPct - minV) / span) * 46);
      return { x, y };
    });
    const last = coords[coords.length - 1];
    const mid1 = coords[Math.floor(coords.length * 0.35)];
    const mid2 = coords[Math.floor(coords.length * 0.7)];
    return {
      points: coords.map((c) => `${c.x},${c.y}`).join(' '),
      dots: [
        { x: mid1.x, y: mid1.y, lime: false },
        { x: mid2.x, y: mid2.y, lime: false },
        { x: last.x, y: last.y, lime: true },
      ],
    };
  }, [radarData]);

  const hotspots = useMemo(() => {
    const rootPct = radarData?.center.rootWetnessPct ?? 49;
    const profPct = radarData?.center.profileWetnessPct ?? 52;
    const runoff = radarData?.center.riverDischargeM3s;
    return [
      { left: '12%', top: '58%', label: 'Root-zone moisture', value: `${rootPct}% GWETROOT` },
      { left: '33%', top: '41%', label: 'Deep soil moisture', value: `${profPct}% GWETPROF` },
      { left: '70%', top: '66%', label: 'WHO turbidity limit', value: '< 1.0 NTU' },
      {
        left: '83%',
        top: '47%',
        label: 'Basin runoff',
        value: runoff !== null && runoff !== undefined ? `${runoff} m³/s` : '117.6 m³/s',
      },
    ];
  }, [radarData]);

  // Trigger count-up for the 4 Solutions stats when the white panel enters viewport
  useEffect(() => {
    const el = solutionsRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setStatsVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!statsVisible) return;
    const targets = [3, 8, 5, 24];
    const start = performance.now();
    const duration = 900;
    let raf = 0;
    const tick = (now: number) => {
      const t = clamp01((now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setStatCounts(targets.map((v) => Math.round(v * eased)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [statsVisible]);

  // Main Scroll Choreography + Video Frame Cache & Canvas Scrubber
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const story = storyRef.current;
    if (!video || !canvas || !story) return;

    const FPS = 24;
    let NF = 121;
    let frames: (Blob | undefined)[] = new Array(NF);
    let cachedCount = 0;
    let want = 0;
    let shown = -1;
    let busy = false;
    let grabActive = false;

    const grabCanvas = document.createElement('canvas');
    grabCanvas.width = 1600;
    grabCanvas.height = 900;
    const grabCtx = grabCanvas.getContext('2d');
    const cvCtx = canvas.getContext('2d');

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        shown = -1;
      }
    };

    const layoutHero = () => {
      const heroCopy = heroCopyRef.current;
      const heroH1 = heroH1Ref.current;
      const heroSpan = heroSpanRef.current;
      if (!heroCopy || !heroH1 || !heroSpan) return;

      const W = window.innerWidth;
      const H = window.innerHeight;
      if (W <= 820) {
        heroCopy.style.top = '';
        heroH1.style.fontSize = '';
        return;
      }

      const bw = W * 1.06;
      const bh = H * 1.12;
      const k = Math.max(bw / 1600, bh / 900);
      const fernTop = -0.09 * H + (bh - 900 * k) / 2 + 245 * k + 0.06 * H;
      let fs = Math.min(104, 72 * k);
      heroH1.style.fontSize = `${fs.toFixed(1)}px`;

      const lineW = heroSpan.getBoundingClientRect().width;
      if (lineW > 0.86 * W) {
        fs = fs * ((0.86 * W) / lineW);
        heroH1.style.fontSize = `${fs.toFixed(1)}px`;
      }

      const blockH = heroCopy.offsetHeight;
      const computedTop = Math.max(76, Math.round(fernTop + 0.5 * fs - blockH));
      heroCopy.style.top = `${computedTop}px`;
    };

    const findNearest = (target: number): number => {
      if (frames[target]) return target;
      for (let d = 1; d < NF; d++) {
        if (target - d >= 0 && frames[target - d]) return target - d;
        if (target + d < NF && frames[target + d]) return target + d;
      }
      return -1;
    };

    const drawWant = () => {
      if (busy || !cvCtx) return;
      const idx = findNearest(want);
      if (idx === -1 || idx === shown) return;
      const blob = frames[idx];
      if (!blob) return;

      busy = true;
      createImageBitmap(blob)
        .then((bmp) => {
          const cw = canvas.width;
          const ch = canvas.height;
          const scale = Math.max(cw / bmp.width, ch / bmp.height);
          const dw = bmp.width * scale;
          const dh = bmp.height * scale;
          const dx = (cw - dw) / 2;
          const dy = (ch - dh) / 2;
          cvCtx.clearRect(0, 0, cw, ch);
          cvCtx.drawImage(bmp, dx, dy, dw, dh);
          bmp.close();
          shown = idx;
        })
        .catch(() => {})
        .finally(() => {
          busy = false;
          if (findNearest(want) !== shown) {
            drawWant();
          }
        });
    };

    const captureFrame = (index: number, quality: number) => {
      if (!grabCtx || frames[index]) return;
      try {
        grabCtx.drawImage(video, 0, 0, 1600, 900);
        grabCanvas.toBlob(
          (blob) => {
            if (!blob || frames[index]) return;
            frames[index] = blob;
            cachedCount += 1;
            if (index === want || index === 0) {
              drawWant();
            }
          },
          'image/jpeg',
          quality
        );
      } catch {
        // Ignore CORS/decode transient error; fallback plate remains visible
      }
    };

    const startCaching = () => {
      if (grabActive || !Number.isFinite(video.duration) || video.duration <= 0) return;
      grabActive = true;
      NF = Math.max(2, Math.round(video.duration * FPS));
      frames = new Array(NF);
      captureFrame(0, 0.9);

      const vWithRvfc = video as HTMLVideoElement & {
        requestVideoFrameCallback?: (
          cb: (now: number, meta: { mediaTime: number }) => void
        ) => number;
      };

      if (typeof vWithRvfc.requestVideoFrameCallback === 'function') {
        const onFrame = (_now: number, meta: { mediaTime: number }) => {
          const idx = Math.min(NF - 1, Math.round(meta.mediaTime * FPS));
          if (idx > 0 && !frames[idx]) {
            captureFrame(idx, 0.86);
          }
          if (!video.ended && cachedCount < NF) {
            vWithRvfc.requestVideoFrameCallback?.(onFrame);
          }
        };
        vWithRvfc.requestVideoFrameCallback(onFrame);
        void video.play().catch(() => {});
      } else {
        let i = 1;
        const stepSeek = () => {
          if (i >= NF) return;
          video.currentTime = Math.min(i / FPS, Math.max(0, video.duration - 0.01));
        };
        const onSeeked = () => {
          captureFrame(i, 0.86);
          i += 1;
          if (i < NF) stepSeek();
          else video.removeEventListener('seeked', onSeeked);
        };
        video.addEventListener('seeked', onSeeked);
        stepSeek();
      }
    };

    if (video.readyState >= 2) {
      startCaching();
    } else {
      video.addEventListener('loadeddata', startCaching, { once: true });
    }

    resizeCanvas();
    layoutHero();
    void document.fonts?.ready?.then(() => {
      layoutHero();
    });

    let mx = 0;
    let my = 0;
    let sx = 0;
    let sy = 0;
    let sp = 0;
    let lastT = performance.now();
    let rafId = 0;
    let sparkLen = 260;

    if (sparkPolyRef.current) {
      try {
        sparkLen = Math.ceil(sparkPolyRef.current.getTotalLength()) || 260;
        sparkPolyRef.current.style.strokeDasharray = `${sparkLen}`;
        sparkPolyRef.current.style.strokeDashoffset = `${sparkLen}`;
      } catch {
        // Fallback length
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      mx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
      my = e.clientY / Math.max(1, window.innerHeight) - 0.5;
    };

    const onResize = () => {
      resizeCanvas();
      layoutHero();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    const tick = (now: number) => {
      const dt = Math.min(64, Math.max(1, now - lastT));
      lastT = now;

      const rect = story.getBoundingClientRect();
      const maxScroll = Math.max(1, story.offsetHeight - window.innerHeight);
      const rawP = clamp01(-rect.top / maxScroll);
      const blend = 1 - Math.pow(0.86, dt / 16.7);
      sp += (rawP - sp) * blend;
      if (Math.abs(rawP - sp) < 0.0002) sp = rawP;

      sx += (mx - sx) * 0.06;
      sy += (my - sy) * 0.06;

      // Nav glass state when scrolled past hero
      const shouldNavScroll = window.scrollY > 40;
      setNavScrolled((prev) => (prev !== shouldNavScroll ? shouldNavScroll : prev));

      // Progress bar
      if (progBarRef.current) {
        progBarRef.current.style.transform = `scaleX(${sp.toFixed(4)})`;
      }

      // Video frame target
      const vp = easeInOutCubic(seg(sp, 0.05, 0.7));
      want = Math.round(vp * (NF - 1));
      drawWant();

      // Plate -> Canvas handoff (keep high-res still when resting on Hero or if frames aren't ready)
      if (plateRef.current) {
        const showCanvas = sp > 0.045 && shown >= 0;
        plateRef.current.style.opacity = showCanvas ? '0' : '1';
      }

      // Camera box + cut-out island parallax
      const H = window.innerHeight;
      const heroRestY = (1 - seg(sp, 0, 0.08)) * (0.06 * H);
      const fallbackZoom = cachedCount < 2 ? 1 + seg(sp, 0.04, 0.7) * 0.14 : 1;
      const camTransform = `translate3d(${(-sx * 18).toFixed(1)}px, ${(-sy * 10 + heroRestY).toFixed(1)}px, 0) scale(${fallbackZoom.toFixed(4)})`;
      if (camRef.current) {
        camRef.current.style.transform = camTransform;
      }
      if (camFRef.current) {
        const frontOp = 1 - seg(sp, 0.05, 0.11);
        camFRef.current.style.transform = camTransform;
        camFRef.current.style.visibility =
          cutoutReadyRef.current && frontOp > 0.01 ? 'visible' : 'hidden';
        camFRef.current.style.opacity = frontOp.toFixed(3);
      }

      // Hero L0 & L1 fade out on push-in
      const heroOut = seg(sp, 0.02, 0.12);
      const heroOp = 1 - heroOut;
      if (l0Ref.current) {
        l0Ref.current.style.opacity = heroOp.toFixed(3);
        l0Ref.current.style.transform = `translate3d(0, ${(-heroOut * 36).toFixed(1)}px, 0)`;
      }
      if (l1Ref.current) {
        l1Ref.current.style.opacity = (1 - seg(sp, 0.01, 0.09)).toFixed(3);
      }

      // Floating Rocks Fly-Past
      const fp = seg(sp, 0.02, 0.2);
      const fe = fp * fp;
      if (rock1Ref.current) {
        if (fp >= 1) {
          rock1Ref.current.style.opacity = '0';
          rock1Ref.current.style.visibility = 'hidden';
        } else {
          rock1Ref.current.style.visibility = 'visible';
          rock1Ref.current.style.opacity = (1 - seg(fp, 0.85, 1)).toFixed(3);
          rock1Ref.current.style.transform = `translate3d(${(-0.3 * fp * 70 + sx * -24 * 1.3).toFixed(2)}vw, ${(-0.6 * fp * 60 + sy * -16 * 1.3).toFixed(2)}vh, 0) scale(${(1 + fe * 1.6 * 1.3).toFixed(3)})`;
          rock1Ref.current.style.filter = `blur(${(fe * 5 * 1.3).toFixed(1)}px)`;
        }
      }
      if (rock3Ref.current) {
        if (fp >= 1) {
          rock3Ref.current.style.opacity = '0';
          rock3Ref.current.style.visibility = 'hidden';
        } else {
          rock3Ref.current.style.visibility = 'visible';
          rock3Ref.current.style.opacity = (1 - seg(fp, 0.85, 1)).toFixed(3);
          rock3Ref.current.style.transform = `translate3d(${(1 * fp * 70 + sx * -24 * 1.8).toFixed(2)}vw, ${(0.55 * fp * 60 + sy * -16 * 1.8).toFixed(2)}vh, 0) scale(${(1 + fe * 1.6 * 1.8).toFixed(3)})`;
          rock3Ref.current.style.filter = `blur(${(fe * 5 * 1.8).toFixed(1)}px)`;
        }
      }

      // Fog Bank
      const fg = easeInOutCubic(seg(sp, 0.38, 0.47));
      const fgOut = seg(sp, 0.65, 0.72);
      const fgOp = fg * (1 - fgOut);
      if (fogRef.current) {
        fogRef.current.style.visibility = fgOp > 0.01 ? 'visible' : 'hidden';
        fogRef.current.style.opacity = fgOp.toFixed(3);
        fogRef.current.style.transform = `translate3d(${((fg - 1) * 18 + sx * -10).toFixed(2)}vw, ${(sy * -6).toFixed(1)}px, 0)`;
      }

      // Beat 2: Vision (L2)
      const vIn = seg(sp, 0.16, 0.27);
      const vOut = seg(sp, 0.34, 0.42);
      const vActive = vIn > 0.01 && vOut < 0.99;
      if (l2Ref.current) {
        l2Ref.current.style.visibility = vActive ? 'visible' : 'hidden';
      }
      if (vActive) {
        const subOp = clamp01(vIn * 2 - 0.6) * (1 - vOut);
        const subTransform = `translate3d(0, ${(-vOut * 50).toFixed(1)}px, 0)`;
        if (visionChipRef.current) {
          visionChipRef.current.style.opacity = subOp.toFixed(3);
          visionChipRef.current.style.transform = subTransform;
        }
        if (visionSubRef.current) {
          visionSubRef.current.style.opacity = subOp.toFixed(3);
          visionSubRef.current.style.transform = subTransform;
        }
        visionWordRefs.current.forEach((el, i) => {
          if (!el) return;
          const k = clamp01(vIn * 1.6 - i * 0.08);
          el.style.transform = `translate3d(0, ${((1 - k) * 30 - vOut * 60).toFixed(1)}px, 0)`;
          el.style.filter = `blur(${((1 - k) * 12 + vOut * 14).toFixed(1)}px)`;
          el.style.opacity = (k * (1 - vOut)).toFixed(3);
        });
      }

      // Beat 3: Accounting & Hotspots (L3)
      const aIn = seg(sp, 0.45, 0.55);
      const aOut = seg(sp, 0.63, 0.68);
      const aActive = aIn > 0.01 && aOut < 0.99;
      if (l3Ref.current) {
        l3Ref.current.style.visibility = aActive ? 'visible' : 'hidden';
      }
      if (aActive) {
        const count = acctWordRefs.current.length || 1;
        acctWordRefs.current.forEach((el, i) => {
          if (!el) return;
          const k = clamp01(aIn * 2.2 - (i / count) * 1.2);
          el.style.opacity = ((0.15 + 0.85 * k) * (1 - aOut)).toFixed(3);
          el.style.filter = `blur(${((1 - k) * 6 + aOut * 10).toFixed(1)}px)`;
        });
        hotspotRefs.current.forEach((el, i) => {
          if (!el) return;
          const k = seg(sp, 0.49 + i * 0.02, 0.53 + i * 0.02);
          const sc = k * (1 - aOut);
          el.style.transform = `translate3d(${(sx * -30).toFixed(1)}px, ${(sy * -20).toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
          el.style.opacity = sc.toFixed(3);
          el.style.pointerEvents = sc > 0.25 ? 'auto' : 'none';
        });
      } else {
        hotspotRefs.current.forEach((el) => {
          if (el) el.style.pointerEvents = 'none';
        });
      }

      // Beat 4: Station (L4)
      const sIn = seg(sp, 0.72, 0.82);
      const cIn = easeInOutCubic(seg(sp, 0.74, 0.86));
      const sActive = sIn > 0.01;
      if (l4Ref.current) {
        l4Ref.current.style.visibility = sActive ? 'visible' : 'hidden';
      }
      if (sActive) {
        if (credRef.current) {
          credRef.current.style.opacity = sIn.toFixed(3);
          credRef.current.style.transform = `translate3d(0, ${((1 - sIn) * 30).toFixed(1)}px, 0)`;
          credRef.current.style.filter = `blur(${((1 - sIn) * 8).toFixed(1)}px)`;
        }
        if (cardRef.current) {
          cardRef.current.style.opacity = cIn.toFixed(3);
          cardRef.current.style.transform = `perspective(900px) translate3d(${(sx * -14).toFixed(1)}px, ${((1 - cIn) * 60 + sy * -10).toFixed(1)}px, 0) rotateY(${(sx * 8).toFixed(2)}deg) rotateX(${(-sy * 8).toFixed(2)}deg)`;
        }
        if (cardNumRef.current) {
          const val = Math.round(targetMoistureRef.current * seg(sp, 0.76, 0.9));
          cardNumRef.current.textContent = String(val);
        }
        if (sparkPolyRef.current) {
          const drawP = seg(sp, 0.77, 0.92);
          sparkPolyRef.current.style.strokeDashoffset = `${((1 - drawP) * sparkLen).toFixed(1)}`;
        }
        featRowRefs.current.forEach((el, i) => {
          if (!el) return;
          const k = easeInOutCubic(seg(sp, 0.76 + i * 0.025, 0.82 + i * 0.025));
          el.style.opacity = k.toFixed(3);
          el.style.transform = `translateX(${((1 - k) * 40).toFixed(1)}px)`;
          el.style.pointerEvents = k > 0.35 ? 'auto' : 'none';
        });
      } else {
        featRowRefs.current.forEach((el) => {
          if (el) el.style.pointerEvents = 'none';
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      video.removeEventListener('loadeddata', startCaching);
    };
  }, [sparklineCoords]);

  const scrollToWorkbench = (tab?: WorkspaceTab) => {
    if (tab) onSelectWorkspace(tab);
    const el = document.getElementById('workbench');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCardMouseMove = (idx: number, e: React.MouseEvent<HTMLButtonElement>) => {
    const el = cardTiltRefs.current[idx];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -8;
    const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 10;
    el.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`;
  };

  const handleCardMouseLeave = (idx: number) => {
    const el = cardTiltRefs.current[idx];
    if (el) {
      el.style.transform = '';
    }
  };

  let visionWordIdx = 0;

  return (
    <div className="min-h-screen">
      {/* Fixed 3-Column Navigation */}
      <header className={`ht-nav ${navScrolled ? 'scrolled' : ''}`}>
        <a
          href="#story"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="ht-logo"
        >
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 2l12 7v14l-12 7-12-7V9z" fill="currentColor" />
            <path
              d="M16 7.5c0 0-5.5 6.4-5.5 10.6a5.5 5.5 0 0 0 11 0c0-4.2-5.5-10.6-5.5-10.6z"
              fill="#c6f35c"
            />
          </svg>
          <span>HydroTrace</span>
        </a>

        <nav className="ht-menu" aria-label="Primary sections">
          <button
            type="button"
            onClick={() => scrollToWorkbench('radar')}
            className="ht-menu-link"
          >
            <span>AR Radar</span>
            <span className="ht-chev" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToWorkbench('lab')}
            className="ht-menu-link"
          >
            <span>Vision Lab</span>
            <span className="ht-chev" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToWorkbench('simulator')}
            className="ht-menu-link"
          >
            <span>Treatment Sim</span>
            <span className="ht-chev" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToWorkbench('map')}
            className="ht-menu-link"
          >
            <span>Watershed Map</span>
            <span className="ht-chev" aria-hidden="true" />
          </button>
        </nav>

        <button
          type="button"
          onClick={() => scrollToWorkbench('radar')}
          className="ht-talk"
        >
          <span>OPEN RADAR</span>
          <span className="ht-talk-sq" aria-hidden="true">
            ›
          </span>
        </button>
      </header>

      {/* 640vh Pinned 4-Beat Scroll Fly-In Story */}
      <section id="story" ref={storyRef} aria-label="HydroTrace watershed fly-in story">
        <div className="ht-stage">
          {/* 1. Back Camera Box */}
          <div className="ht-cam" ref={camRef}>
            <canvas id="cv" ref={canvasRef} />
            <img
              ref={plateRef}
              className="ht-plate"
              src={HERO_STILL_URL}
              alt="Floating moss-covered rock island suspended in pale mist"
              referrerPolicy="no-referrer"
            />
            <div className="ht-mist" aria-hidden="true" />
          </div>

          {/* 2. Hidden Video Frame Source */}
          <video
            id="push"
            ref={videoRef}
            src={VIDEO_URL}
            muted
            playsInline
            preload="auto"
            crossOrigin="anonymous"
            style={{
              position: 'absolute',
              width: 2,
              height: 2,
              opacity: 0,
              pointerEvents: 'none',
            }}
          />

          {/* 3. Rolling Fog Bank */}
          <div className="ht-fog" ref={fogRef} aria-hidden="true">
            <div className="ht-fog-f0" />
            <div className="ht-fog-f1" style={{ backgroundImage: FOG_F1_SVG }} />
            <div className="ht-fog-f2" style={{ backgroundImage: FOG_F2_SVG }} />
          </div>

          {/* 4. Layer L0: Hero Headline (ferns overlap bottom of letters) */}
          <div className="ht-layer" ref={l0Ref}>
            <div className="ht-hero-copy" ref={heroCopyRef}>
              <span className="ht-chip">UN SDG 6 · NASA HYDROLOGY</span>
              <h1 ref={heroH1Ref}>
                <span className="ht-hero-line">
                  <span ref={heroSpanRef}>
                    Measure the <span className="ht-hero-script">Living Water</span>
                  </span>
                </span>
              </h1>
            </div>
          </div>

          {/* 5. Front Cut-Out Camera Box (ferns in front of headline) */}
          <div className="ht-cam ht-camF" ref={camFRef} aria-hidden="true">
            <img
              className="ht-plate"
              src={CUTOUT_URL}
              alt=""
              referrerPolicy="no-referrer"
              onLoad={() => setCutoutReady(true)}
            />
          </div>

          {/* 6. Two Floating Rock Sprites */}
          <div className="ht-rock ht-rk1" ref={rock1Ref} aria-hidden="true">
            <div className="ht-bob">
              <img
                src={ROCK_SHEET_URL}
                alt=""
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  maxWidth: 'none',
                  width: `${(1200 / 260) * 100}%`,
                  height: 'auto',
                  left: `${-(30 / 260) * 100}%`,
                  top: `${-(200 / 295) * 100}%`,
                }}
              />
            </div>
          </div>

          <div className="ht-rock ht-rk3" ref={rock3Ref} aria-hidden="true">
            <div className="ht-bob">
              <img
                src={ROCK_SHEET_URL}
                alt=""
                referrerPolicy="no-referrer"
                style={{
                  position: 'absolute',
                  maxWidth: 'none',
                  width: `${(1200 / 265) * 100}%`,
                  height: 'auto',
                  left: `${-(895 / 265) * 100}%`,
                  top: `${-(240 / 270) * 100}%`,
                }}
              />
            </div>
          </div>

          {/* 7a. Layer L1: Hero HUD, Caption & Scroll Hint */}
          <div className="ht-layer" ref={l1Ref}>
            <div className="ht-hud">
              <span className="ht-hud-cross" aria-hidden="true" />
              <span className="ht-hud-brackets" aria-hidden="true" />
              <span className="ht-chip">SOIL-MOISTURE RADAR</span>
              <pre>
                {`LAT  ${formatCoord(activeLat, 'N', 'S')}\nLON ${formatCoord(activeLng, 'E', 'W')}\n${
                  radarData
                    ? `DEPTH ~${Math.max(
                        1,
                        Math.round(
                          46 * Math.pow(Math.max(0.05, 1 - radarData.center.profileWetnessPct / 100), 1.42)
                        )
                      )} M · ${radarData.center.profileWetnessPct}% SAT`
                    : 'ELEV 842 M · MERRA-2'
                }`}
              </pre>
            </div>

            <div className="ht-caption">
              NASA soil-moisture &amp; watershed indicators
              <br />
              insights. Powered by NASA MERRA-2,
              <br />
              live AR, and community science.
            </div>

            <div className="ht-scroll-hint">
              <span>SCROLL TO EXPLORE</span>
              <span className="ht-scroll-circle" aria-hidden="true">
                <span />
              </span>
            </div>
          </div>

          {/* 7b. Layer L2: Vision Statement */}
          <div className="ht-layer" ref={l2Ref} style={{ visibility: 'hidden' }}>
            <div className="ht-vision">
              <span className="ht-chip" ref={visionChipRef}>
                OUR MISSION
              </span>
              <h2>
                {VISION_LINES.map((line, lIdx) => (
                  <React.Fragment key={lIdx}>
                    {line.map((word) => {
                      const idx = visionWordIdx++;
                      return (
                        <React.Fragment key={`${lIdx}-${word}-${idx}`}>
                          <span
                            ref={(el) => {
                              visionWordRefs.current[idx] = el;
                            }}
                            className={word === 'Verified,' ? 'ht-vision-script' : undefined}
                          >
                            {word}
                          </span>{' '}
                        </React.Fragment>
                      );
                    })}
                    {lIdx < VISION_LINES.length - 1 && <br />}
                  </React.Fragment>
                ))}
              </h2>
              <p ref={visionSubRef}>
                Camera-guided AR soil-moisture visualization and
                <br />
                WHO water diagnostics built for every community.
              </p>
            </div>
          </div>

          {/* 7c. Layer L3: Landscape Accounting & 4 Interactive Hotspots */}
          <div className="ht-layer" ref={l3Ref} style={{ visibility: 'hidden' }}>
            <p className="ht-acct">
              {ACCOUNTING_WORDS.map((word, idx) => {
                const isScriptHighlight =
                  word === 'verifiable' || word === 'clean-water' || word === 'metrics';
                return (
                  <React.Fragment key={`${word}-${idx}`}>
                    <span
                      ref={(el) => {
                        acctWordRefs.current[idx] = el;
                      }}
                      className={isScriptHighlight ? 'font-script text-[#1f5133]' : undefined}
                    >
                      {word}
                    </span>{' '}
                  </React.Fragment>
                );
              })}
            </p>

            {hotspots.map((hs, idx) => (
              <button
                key={hs.label}
                type="button"
                ref={(el) => {
                  hotspotRefs.current[idx] = el;
                }}
                onClick={() => setActiveHotspot((prev) => (prev === idx ? null : idx))}
                style={{ left: hs.left, top: hs.top }}
                className={`ht-hotspot ${activeHotspot === idx ? 'on' : ''}`}
              >
                <span className="ht-hs-dot" aria-hidden="true" />
                <span className="ht-hs-label">
                  <span>{hs.label}</span>
                  <em>{hs.value}</em>
                </span>
              </button>
            ))}
          </div>

          {/* 7d. Layer L4: Field Station, Glass Carbon/Moisture Card & Feature List */}
          <div className="ht-layer" ref={l4Ref} style={{ visibility: 'hidden' }}>
            <div className="ht-cred" ref={credRef}>
              <span className="ht-cred-tag">✕ {activeLocationLabel} · Station</span>
              <div className="font-display">
                Scientific precision for{' '}
                <span className="font-script text-[#1b4a2e]">clean water &amp; sanitation</span>
              </div>
            </div>

            <div className="ht-card ht-interactive" ref={cardRef}>
              <h4>
                Subsurface moisture
                <br />
                balance
              </h4>
              <div className="ht-card-note">NASA MERRA-2 · 7 days</div>
              <div className="ht-card-num-row">
                <span className="ht-card-num" ref={cardNumRef}>
                  0
                </span>
                <span className="ht-card-unit">% sat</span>
              </div>
              <span className="ht-card-delta">
                {radarData
                  ? `${radarData.center.anomalyPct >= 0 ? '+' : ''}${radarData.center.anomalyPct}% norm`
                  : '+14% norm'}
              </span>

              <svg width="220" height="70" viewBox="0 0 220 70" className="mt-2 overflow-visible">
                <polyline
                  ref={sparkPolyRef}
                  fill="none"
                  stroke="#c6f35c"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={sparklineCoords.points}
                />
                {sparklineCoords.dots.map((dot, idx) => (
                  <circle
                    key={idx}
                    cx={dot.x}
                    cy={dot.y}
                    r={dot.lime ? 3.4 : 2.4}
                    fill={dot.lime ? '#c6f35c' : '#ffffff'}
                  />
                ))}
              </svg>

              <div className="ht-card-foot">
                <span>D-6</span>
                <span>D-4</span>
                <span>D-2</span>
                <span>TODAY</span>
              </div>
            </div>

            <div className="ht-feats">
              {STATION_FEATURES.map((feat, idx) => (
                <button
                  key={feat.idx}
                  type="button"
                  ref={(el) => {
                    featRowRefs.current[idx] = el;
                  }}
                  onClick={() => {
                    setActiveFeature(idx);
                    scrollToWorkbench(feat.tab);
                  }}
                  className={`ht-feat-row w-full text-left ${activeFeature === idx ? 'on' : ''}`}
                >
                  <span className="ht-feat-idx">{feat.idx}</span>
                  <span>{feat.label}</span>
                  <span className="ht-feat-arrow" aria-hidden="true">
                    →
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* 8. Scroll Story Progress Bar */}
          <div className="ht-prog" aria-hidden="true">
            <div className="ht-prog-bar" ref={progBarRef} />
          </div>
        </div>
      </section>

      {/* Beat 5: Sliding White Solutions Panel + 3 Tilting Cards + 4 Count-Up Stats + Live Workbench */}
      <section id="solutions" ref={solutionsRef} className="ht-solutions">
        <div className="max-w-[1380px] mx-auto space-y-12">
          {/* Solutions Header */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-4 max-w-2xl">
              <span className="ht-chip">HYDROTRACE SOLUTIONS</span>
              <h2 className="font-display text-3xl sm:text-5xl tracking-[-0.015em] leading-[1.06] text-[#10291a]">
                Field-ready intelligence for{' '}
                <span className="font-script text-[#2c5e3f]">every watershed.</span>
              </h2>
            </div>
            <p className="text-sm sm:text-base text-[#2c4434] max-w-md leading-relaxed">
              Launch any HydroTrace instrument below to scan subsurface water depth in live camera
              AR, grade water samples against WHO benchmarks, or log verified watershed reports.
            </p>
          </div>

          {/* 3 Tilting Solution Image Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <button
              type="button"
              ref={(el) => {
                cardTiltRefs.current[0] = el;
              }}
              onMouseMove={(e) => handleCardMouseMove(0, e)}
              onMouseLeave={() => handleCardMouseLeave(0)}
              onClick={() => scrollToWorkbench('radar')}
              className="group ht-sol-card text-left flex flex-col cursor-pointer"
            >
              <div className="h-52 w-full overflow-hidden bg-[#dfe3e0]">
                <img
                  src="/src/assets/images/solution_camera_gps_ar_1796062342044.jpg"
                  alt="Field hydrologist holding smartphone showing AR groundwater depth contours over a river valley"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <span className="ht-mono text-[#2c4434]">01 · AR Water Radar</span>
                  <h3 className="font-display text-2xl tracking-[-0.01em] text-[#10291a]">
                    Camera &amp; GPS{' '}
                    <span className="font-script text-[#2c5e3f]">Groundwater</span> Finder
                  </h3>
                  <p className="text-sm text-[#2c4434] leading-relaxed">
                    Color-coded NASA MERRA-2 depth-to-water sprites and river discharge bearings
                    projected in real time through your camera.
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 ht-mono text-[#10291a]">
                  <span>Launch AR Radar</span>
                  <span className="ht-talk-sq" aria-hidden="true">
                    ›
                  </span>
                </span>
              </div>
            </button>

            <button
              type="button"
              ref={(el) => {
                cardTiltRefs.current[1] = el;
              }}
              onMouseMove={(e) => handleCardMouseMove(1, e)}
              onMouseLeave={() => handleCardMouseLeave(1)}
              onClick={() => scrollToWorkbench('map')}
              className="group ht-sol-card text-left flex flex-col cursor-pointer"
            >
              <div className="h-52 w-full overflow-hidden bg-[#dfe3e0]">
                <img
                  src="/src/assets/images/solution_community_mapping_1796062342202.jpg"
                  alt="Aerial view of winding watershed river valley with hydrological monitoring station"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <span className="ht-mono text-[#2c4434]">02 · Watershed Atlas</span>
                  <h3 className="font-display text-2xl tracking-[-0.01em] text-[#10291a]">
                    Community <span className="font-script text-[#2c5e3f]">Mapping</span> &amp;
                    Briefings
                  </h3>
                  <p className="text-sm text-[#2c4434] leading-relaxed">
                    Live Google Maps and Firestore community ledger with Search-grounded regional
                    drought and utility advisories.
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 ht-mono text-[#10291a]">
                  <span>Open Watershed Map</span>
                  <span className="ht-talk-sq" aria-hidden="true">
                    ›
                  </span>
                </span>
              </div>
            </button>

            <button
              type="button"
              ref={(el) => {
                cardTiltRefs.current[2] = el;
              }}
              onMouseMove={(e) => handleCardMouseMove(2, e)}
              onMouseLeave={() => handleCardMouseLeave(2)}
              onClick={() => scrollToWorkbench('lab')}
              className="group ht-sol-card text-left flex flex-col cursor-pointer"
            >
              <div className="h-52 w-full overflow-hidden bg-[#dfe3e0]">
                <img
                  src="/src/assets/images/solution_sample_diagnostics_1796062342934.jpg"
                  alt="Water sample vials, digital turbidity sensor probe, and solar filtration flask beside a stream"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <span className="ht-mono text-[#2c4434]">03 · Vision Lab &amp; WHO Sim</span>
                  <h3 className="font-display text-2xl tracking-[-0.01em] text-[#10291a]">
                    Sample <span className="font-script text-[#2c5e3f]">Diagnostics</span> &amp;
                    Treatment
                  </h3>
                  <p className="text-sm text-[#2c4434] leading-relaxed">
                    Diagnose turbidity, leaks, and algal runoff with AI vision and simulate 5-stage
                    WHO potable water treatment.
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 ht-mono text-[#10291a]">
                  <span>Open Vision Lab</span>
                  <span className="ht-talk-sq" aria-hidden="true">
                    ›
                  </span>
                </span>
              </div>
            </button>
          </div>

          {/* 4 Count-Up Stats */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-[#10291a]/12 py-7">
            <div className="space-y-1">
              <div className="font-display text-4xl sm:text-5xl tracking-[-0.02em] text-[#10291a] tabular-nums">
                {statCounts[0]}{' '}
                <span className="font-script text-lg text-[#2c5e3f]">layers</span>
              </div>
              <p className="ht-mono text-[#2c4434]">NASA MERRA-2 depth strata</p>
            </div>
            <div className="space-y-1">
              <div className="font-display text-4xl sm:text-5xl tracking-[-0.02em] text-[#10291a] tabular-nums">
                {statCounts[1]}{' '}
                <span className="font-script text-lg text-[#2c5e3f]">vectors</span>
              </div>
              <p className="ht-mono text-[#2c4434]">Compass bearings per GPS fix</p>
            </div>
            <div className="space-y-1">
              <div className="font-display text-4xl sm:text-5xl tracking-[-0.02em] text-[#10291a] tabular-nums">
                {statCounts[2]}{' '}
                <span className="font-script text-lg text-[#2c5e3f]">stages</span>
              </div>
              <p className="ht-mono text-[#2c4434]">WHO potable water treatment</p>
            </div>
            <div className="space-y-1">
              <div className="font-display text-4xl sm:text-5xl tracking-[-0.02em] text-[#10291a] tabular-nums">
                {statCounts[3]}{' '}
                <span className="font-script text-lg text-[#2c5e3f]">hrs</span>
              </div>
              <p className="ht-mono text-[#2c4434]">Continuous watershed ledger</p>
            </div>
          </div>

          {/* Live Interactive HydroTrace Field Workbench */}
          <div id="workbench" className="scroll-mt-24 pt-2">
            {children}
          </div>
        </div>
      </section>
    </div>
  );
};
