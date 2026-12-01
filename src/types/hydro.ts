export type WorkspaceTab = 'radar' | 'lab' | 'simulator' | 'map';

export interface WorkspaceUser {
  uid: string;
  displayName: string | null;
  email: string | null;
}

export type WaterLevelState = 'high' | 'normal' | 'low';

export interface NasaTrendPoint {
  date: string;
  wetnessPct: number;
  precipMm?: number;
}

export interface NasaSectorNode {
  cardinal: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
  bearingDeg: number;
  lat: number;
  lng: number;
  distanceKm: number;
  hasLandData: boolean;
  surfaceWetnessPct: number;
  profileWetnessPct: number;
  rootWetnessPct: number;
  precipMm7d: number;
  anomalyVsNormalPct: number;
  deltaVsCenterPct: number;
  elevationM: number | null;
  riverDischargeM3s: number | null;
  waterFinderScore: number;
  waterLevelState: WaterLevelState;
  trend7d: NasaTrendPoint[];
}

export interface WaterFinderSummary {
  bestCardinal: NasaSectorNode['cardinal'];
  bestBearingDeg: number;
  bestDistanceKm: number;
  bestProfileWetnessPct: number;
  bestReason: string;
  driestCardinal: NasaSectorNode['cardinal'];
  driestBearingDeg: number;
  localGroundwaterVerdict: string;
}

export interface NasaWaterRadarData {
  source: string;
  syncedAtIso?: string;
  cacheHit?: boolean;
  observationWindow: {
    start: string;
    end: string;
    latestDate: string;
  };
  center: {
    lat: number;
    lng: number;
    elevationM: number | null;
    riverDischargeM3s: number | null;
    surfaceWetnessPct: number;
    rootWetnessPct: number;
    profileWetnessPct: number;
    climatologyNormalPct: number;
    rootClimatologyNormalPct: number;
    anomalyPct: number;
    precipMm7d: number;
    evapFluxAvg: number | null;
    airTempC?: number | null;
    relHumidityPct?: number | null;
    waterLevelState: WaterLevelState;
    trend7d: NasaTrendPoint[];
  };
  waterFinderSummary: WaterFinderSummary;
  sectors: NasaSectorNode[];
}

export interface NearbyWaterResponse {
  summaryText: string;
  places: { title: string; uri: string }[];
}

export type ReportCategory = 'contamination' | 'pipe_leak' | 'algal_bloom' | 'safe_source';
export type ReportSeverity = 'safe' | 'advisory' | 'critical';
export type ReportStatus = 'reported' | 'verified' | 'mitigated';

export interface DiagnosticResult {
  sampleTitle: string;
  category: ReportCategory;
  severity: ReportSeverity;
  confidencePct: number;
  estimatedMetricLabel: string;
  sdgTarget: string;
  primaryFinding: string;
  whoStandardComparison: string;
  visualSignals: string[];
  remediationSteps: string[];
}

export interface WaterReportRecord {
  id: string;
  authorUid: string;
  authorName: string;
  category: ReportCategory;
  title: string;
  description: string;
  severity: ReportSeverity;
  status: ReportStatus;
  latitude: number;
  longitude: number;
  locationLabel: string;
  estimatedMetricLabel: string;
  nasaWetnessContext: string;
  verificationCount: number;
  isSeededBaseline?: boolean;
  createdAtMs?: number;
}

export interface DraftReportFromLab {
  title: string;
  category: ReportCategory;
  severity: ReportSeverity;
  description: string;
  estimatedMetricLabel: string;
  nasaWetnessContext: string;
  latitude: number;
  longitude: number;
  locationLabel: string;
}

export interface LocationPreset {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
}
