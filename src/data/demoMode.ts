import { LOCATION_PRESETS } from './fieldBaseline';
import type {
  DiagnosticResult,
  DraftReportFromLab,
  NasaSectorNode,
  NasaTrendPoint,
  NasaWaterRadarData,
  NearbyWaterResponse,
  ReportCategory,
  ReportSeverity,
  WaterLevelState,
  WaterReportRecord,
  WorkspaceTab,
  WorkspaceUser,
} from '../types/hydro';

const STORAGE_KEY = 'hydrotrace.demo.v1';
const TABS: WorkspaceTab[] = ['radar', 'lab', 'simulator', 'map'];
const CARDINALS: NasaSectorNode['cardinal'][] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const BEARINGS = [0, 45, 90, 135, 180, 225, 270, 315];

export interface DemoLocation {
  lat: number;
  lng: number;
  label: string;
}

export interface DemoState {
  enabled: boolean;
  reports: WaterReportRecord[];
  verifications: Record<string, string[]>;
  activeTab: WorkspaceTab;
  location: DemoLocation;
}

export const DEMO_USER: WorkspaceUser = {
  uid: 'hydrotrace-demo-steward',
  displayName: 'Demo Steward',
  email: 'demo@hydrotrace.local',
};

export const DEFAULT_DEMO_STATE: DemoState = {
  enabled: true,
  reports: [],
  verifications: {},
  activeTab: 'radar',
  location: {
    lat: LOCATION_PRESETS[0].lat,
    lng: LOCATION_PRESETS[0].lng,
    label: LOCATION_PRESETS[0].name,
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function unit(lat: number, lng: number, salt: number): number {
  const raw = Math.sin(lat * 12.9898 + lng * 78.233 + salt * 37.719) * 43758.5453;
  return raw - Math.floor(raw);
}

function ymd(date: Date): string {
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(
    date.getUTCDate()
  ).padStart(2, '0')}`;
}

function monthDay(date: Date): string {
  return `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(
    date.getUTCDate()
  ).padStart(2, '0')}`;
}

function isReport(value: unknown): value is WaterReportRecord {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WaterReportRecord>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.latitude === 'number' &&
    typeof candidate.longitude === 'number' &&
    typeof candidate.category === 'string'
  );
}

export function loadDemoState(): DemoState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_DEMO_STATE, location: { ...DEFAULT_DEMO_STATE.location } };
  }
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DEMO_STATE, location: { ...DEFAULT_DEMO_STATE.location } };
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    const storedLocation = parsed.location;
    const validTab = TABS.includes(parsed.activeTab as WorkspaceTab);
    const verifications: Record<string, string[]> = {};
    if (parsed.verifications && typeof parsed.verifications === 'object') {
      Object.entries(parsed.verifications).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          verifications[key] = value.filter((uid) => typeof uid === 'string').slice(0, 200);
        }
      });
    }
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      reports: Array.isArray(parsed.reports) ? parsed.reports.filter(isReport).slice(0, 60) : [],
      verifications,
      activeTab: validTab ? (parsed.activeTab as WorkspaceTab) : DEFAULT_DEMO_STATE.activeTab,
      location:
        storedLocation &&
        Number.isFinite(storedLocation.lat) &&
        Number.isFinite(storedLocation.lng) &&
        typeof storedLocation.label === 'string'
          ? { ...storedLocation }
          : { ...DEFAULT_DEMO_STATE.location },
    };
  } catch {
    return { ...DEFAULT_DEMO_STATE, location: { ...DEFAULT_DEMO_STATE.location } };
  }
}

export function saveDemoState(state: DemoState): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    return;
  }
}

export function createDemoReport(
  draft: DraftReportFromLab,
  authorUid: string,
  authorName: string
): WaterReportRecord {
  return {
    id: `demo-report-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    authorUid,
    authorName: authorName.slice(0, 80),
    category: draft.category,
    title: draft.title,
    description: draft.description,
    severity: draft.severity,
    status: 'reported',
    latitude: draft.latitude,
    longitude: draft.longitude,
    locationLabel: draft.locationLabel,
    estimatedMetricLabel: draft.estimatedMetricLabel,
    nasaWetnessContext: draft.nasaWetnessContext,
    verificationCount: 0,
    createdAtMs: Date.now(),
  };
}

export function buildDemoRadarData(lat: number, lng: number): NasaWaterRadarData {
  const surfaceWetnessPct = 30 + Math.round(unit(lat, lng, 1) * 30);
  const rootWetnessPct = 36 + Math.round(unit(lat, lng, 2) * 30);
  const profileWetnessPct = 40 + Math.round(unit(lat, lng, 3) * 30);
  const climatologyNormalPct = 42 + Math.round(unit(lat, lng, 4) * 12);
  const rootClimatologyNormalPct = 40 + Math.round(unit(lat, lng, 5) * 14);
  const centerState: WaterLevelState =
    profileWetnessPct >= 62 ? 'high' : profileWetnessPct < 40 ? 'low' : 'normal';

  const trend7d: NasaTrendPoint[] = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - (6 - index));
    return {
      date: monthDay(date),
      wetnessPct: clamp(profileWetnessPct + Math.round((unit(lat, lng, 60 + index) - 0.5) * 14), 1, 99),
      precipMm: Number((unit(lat, lng, 70 + index) * 9).toFixed(1)),
    };
  });

  const sectors: NasaSectorNode[] = CARDINALS.map((cardinal, index) => {
    const rad = (BEARINGS[index] * Math.PI) / 180;
    const distanceKm = Number((2.5 + unit(lat, lng, 20 + index) * 16).toFixed(1));
    const lngScale = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    const sectorSurface = clamp(
      Math.round(surfaceWetnessPct + (unit(lat, lng, 30 + index) - 0.5) * 28),
      1,
      99
    );
    const sectorRoot = clamp(
      Math.round(rootWetnessPct + (unit(lat, lng, 40 + index) - 0.5) * 26),
      1,
      99
    );
    const sectorProfile = clamp(
      Math.round(profileWetnessPct + (unit(lat, lng, 50 + index) - 0.5) * 30),
      1,
      99
    );
    const precipMm7d = Number((unit(lat, lng, 80 + index) * 28).toFixed(1));
    const riverDischargeM3s =
      unit(lat, lng, 90 + index) > 0.35
        ? Number((3 + unit(lat, lng, 100 + index) * 110).toFixed(1))
        : null;
    const score = clamp(
      Math.round(
        sectorProfile * 0.6 +
          sectorRoot * 0.25 +
          precipMm7d * 0.15 +
          (riverDischargeM3s === null ? 0 : Math.min(12, Math.log10(riverDischargeM3s + 1) * 6))
      ),
      1,
      99
    );
    const state: WaterLevelState =
      sectorProfile >= 62 ? 'high' : sectorProfile < 40 ? 'low' : 'normal';

    return {
      cardinal,
      bearingDeg: BEARINGS[index],
      lat: Number(clamp(lat + (distanceKm / 111) * Math.cos(rad), -85, 85).toFixed(4)),
      lng: Number(
        clamp(lng + (distanceKm / (111 * lngScale)) * Math.sin(rad), -180, 180).toFixed(4)
      ),
      distanceKm,
      hasLandData: true,
      surfaceWetnessPct: sectorSurface,
      profileWetnessPct: sectorProfile,
      rootWetnessPct: sectorRoot,
      precipMm7d,
      anomalyVsNormalPct: sectorProfile - climatologyNormalPct,
      deltaVsCenterPct: sectorProfile - profileWetnessPct,
      elevationM: Math.round(10 + unit(lat, lng, 110 + index) * 640),
      riverDischargeM3s,
      waterFinderScore: score,
      waterLevelState: state,
      trend7d: trend7d.map((point, pointIndex) => ({
        date: point.date,
        wetnessPct: clamp(
          sectorProfile + Math.round((unit(lat, lng, 120 + index * 7 + pointIndex) - 0.5) * 12),
          1,
          99
        ),
      })),
    };
  });

  const best = sectors.reduce((a, b) => (b.waterFinderScore > a.waterFinderScore ? b : a));
  const driest = sectors.reduce((a, b) => (b.profileWetnessPct < a.profileWetnessPct ? b : a));
  const now = new Date();
  const endDate = new Date(now);
  endDate.setUTCDate(endDate.getUTCDate() - 4);
  const startDate = new Date(endDate);
  startDate.setUTCDate(startDate.getUTCDate() - 13);

  return {
    source: 'HydroTrace Demo Mode · Synthetic Hydrology Snapshot',
    syncedAtIso: now.toISOString(),
    cacheHit: false,
    observationWindow: {
      start: ymd(startDate),
      end: ymd(endDate),
      latestDate: ymd(endDate),
    },
    center: {
      lat,
      lng,
      elevationM: Math.round(10 + unit(lat, lng, 12) * 640),
      riverDischargeM3s: Number((6 + unit(lat, lng, 13) * 120).toFixed(1)),
      surfaceWetnessPct,
      rootWetnessPct,
      profileWetnessPct,
      climatologyNormalPct,
      rootClimatologyNormalPct,
      anomalyPct: profileWetnessPct - climatologyNormalPct,
      precipMm7d: Number((unit(lat, lng, 14) * 32).toFixed(1)),
      evapFluxAvg: Number((2 + unit(lat, lng, 15) * 4).toFixed(1)),
      airTempC: Number((18 + unit(lat, lng, 16) * 22).toFixed(1)),
      relHumidityPct: 32 + Math.round(unit(lat, lng, 17) * 48),
      waterLevelState: centerState,
      trend7d,
    },
    waterFinderSummary: {
      bestCardinal: best.cardinal,
      bestBearingDeg: best.bearingDeg,
      bestDistanceKm: best.distanceKm,
      bestProfileWetnessPct: best.profileWetnessPct,
      bestReason: `Demo sector ${best.cardinal} shows the strongest simulated subsurface moisture (${best.profileWetnessPct}%).`,
      driestCardinal: driest.cardinal,
      driestBearingDeg: driest.bearingDeg,
      localGroundwaterVerdict: `Synthetic profile moisture is ${profileWetnessPct}% versus a ${climatologyNormalPct}% seasonal normal. Verify with a field instrument before use.`,
    },
    sectors,
  };
}

export function buildDemoNearbyWater(lat: number, lng: number): NearbyWaterResponse {
  const query = (term: string) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${term} near ${lat.toFixed(4)}, ${lng.toFixed(4)}`
    )}`;
  return {
    summaryText: `DEMO RESULTS — sample water sources around ${lat.toFixed(2)}, ${lng.toFixed(
      2
    )}. These are illustrative map searches, not verified field locations. Confirm potability on site before use.`,
    places: [
      { title: 'Municipal drinking-water refill point (sample)', uri: query('drinking water refill') },
      { title: 'Public well or hand pump (sample)', uri: query('public well hand pump') },
      { title: 'Nearby river or stream access (sample)', uri: query('river stream access') },
      { title: 'Community filtration kiosk (sample)', uri: query('water filtration kiosk') },
    ],
  };
}

export function buildDemoDiagnostic(params: {
  sourceType: string;
  label: string;
  nasaContext: string;
}): DiagnosticResult {
  const text = `${params.label} ${params.sourceType}`.toLowerCase();
  let category: ReportCategory = 'contamination';
  if (/pipe|leak|valve|main|joint/.test(text)) category = 'pipe_leak';
  else if (/alga|bloom|green|cyan|pond|canal|eutroph/.test(text)) category = 'algal_bloom';
  else if (/safe|tap|spring|refill|kiosk|ro |uv/.test(text)) category = 'safe_source';

  const severity: ReportSeverity =
    category === 'safe_source' ? 'safe' : category === 'contamination' ? 'advisory' : 'critical';
  const confidence = 82 + Math.round(unit(params.label.length, params.sourceType.length, 1) * 12);
  const context = params.nasaContext ? ` Context: ${params.nasaContext.slice(0, 120)}.` : '';

  if (category === 'pipe_leak') {
    return {
      sampleTitle: 'Pressurized Distribution Joint Leak',
      category,
      severity,
      confidencePct: confidence,
      estimatedMetricLabel: '~180 L/day Loss',
      sdgTarget: 'SDG 6.1 · 6.4',
      primaryFinding: `Visible continuous discharge at a corroded distribution joint.${context}`,
      whoStandardComparison: 'Unaccounted-for treated water losses raise contamination risk at the break.',
      visualSignals: ['Continuous pressurized stream', 'Corrosion collar', 'Curb-side pooling'],
      remediationSteps: [
        'Isolate the segment and notify the utility operator.',
        'Flush the nearby tap before any domestic use.',
        'Log the coordinates for repair triage.',
      ],
    };
  }

  if (category === 'algal_bloom') {
    return {
      sampleTitle: 'Eutrophic Surface Bloom',
      category,
      severity,
      confidencePct: confidence,
      estimatedMetricLabel: 'Elevated Cyanobacteria Risk',
      sdgTarget: 'SDG 6.3 · 6.6',
      primaryFinding: `Blue-green surface film and scum accumulation along a slow-moving edge.${context}`,
      whoStandardComparison: 'WHO guidance treats suspected cyanobacterial blooms as unsafe for untreated drinking or bathing.',
      visualSignals: ['Blue-green surface film', 'Scum at littoral edge', 'Reduced water clarity'],
      remediationSteps: [
        'Avoid direct contact and untreated withdrawal.',
        'Sample with a certified lab for microcystin confirmation.',
        'Record upstream nutrient sources for follow-up.',
      ],
    };
  }

  if (category === 'safe_source') {
    return {
      sampleTitle: 'Community Treated Water Point',
      category,
      severity,
      confidencePct: confidence,
      estimatedMetricLabel: 'Field Check · WHO Pass',
      sdgTarget: 'SDG 6.1',
      primaryFinding: `Clear appearance at a managed refill or spring point with no visible contamination.${context}`,
      whoStandardComparison: 'Field appearance is consistent with potable supply; confirm chlorine residual and turbidity with a test kit.',
      visualSignals: ['Clear liquid', 'Managed collection point', 'No visible debris'],
      remediationSteps: [
        'Verify turbidity and free chlorine residual on site.',
        'Confirm the point is publicly accessible and maintained.',
        'Publish the location as a safe reference source.',
      ],
    };
  }

  return {
    sampleTitle: 'Suspended Sediment Field Sample',
    category,
    severity,
    confidencePct: confidence,
    estimatedMetricLabel: '~32 NTU Turbidity',
    sdgTarget: 'SDG 6.3',
    primaryFinding: `Visible clay suspension and elevated turbidity after runoff influence.${context}`,
    whoStandardComparison: 'WHO drinking-water guidance targets turbidity below 1 NTU for disinfected supplies; this sample needs pre-treatment.',
    visualSignals: ['Brown suspended sediment', 'Reduced clarity', 'Settling layer in jar'],
    remediationSteps: [
      'Allow coarse sediment to settle, then decant carefully.',
      'Coagulate, filter, and disinfect before consumption.',
      'Re-test turbidity with a calibrated meter.',
    ],
  };
}

export function buildDemoBriefing(locationQuery: string): {
  locationQuery: string;
  briefingText: string;
  sources: { title: string; uri: string }[];
} {
  return {
    locationQuery,
    briefingText: `DEMO BRIEFING — ${locationQuery}\n\nThis briefing is generated locally from synthetic Hydrology data. Station values, trends, and community reports in demo mode exist only in this browser tab.\n\nPriority: verify any field observation with instruments and local authorities before publishing it as a safety finding. Treatment decisions should combine turbidity, pH, and disinfection checks rather than a single visual signal.`,
    sources: [],
  };
}
