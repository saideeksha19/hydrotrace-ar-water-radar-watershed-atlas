import type { LocationPreset, ReportCategory, WaterReportRecord } from '../types/hydro';

export const AR_HORIZON_IMAGE = '/src/assets/images/ar_field_horizon_1795853103262.jpg';

export const LOCATION_PRESETS: LocationPreset[] = [
  {
    id: 'phoenix',
    name: 'Phoenix Salt River Basin',
    region: 'Arizona, USA',
    lat: 33.4484,
    lng: -112.074,
  },
  {
    id: 'bengaluru',
    name: 'Bengaluru Cauvery Catchment',
    region: 'Karnataka, India',
    lat: 12.9716,
    lng: 77.5946,
  },
  {
    id: 'cape-town',
    name: 'Cape Town Berg Watershed',
    region: 'Western Cape, South Africa',
    lat: -33.9249,
    lng: 18.4241,
  },
  {
    id: 'london',
    name: 'London Thames Basin',
    region: 'United Kingdom',
    lat: 51.5072,
    lng: -0.1276,
  },
  {
    id: 'sacramento',
    name: 'Sacramento-San Joaquin Delta',
    region: 'California, USA',
    lat: 38.5816,
    lng: -121.4944,
  },
];

export interface SpecimenPlate {
  id: string;
  title: string;
  category: ReportCategory;
  sourceType: string;
  defaultNotes: string;
  imageUrl: string;
  caption: string;
}

export const SPECIMEN_PLATES: SpecimenPlate[] = [
  {
    id: 'turbid-well',
    title: 'Suspended Sediment Well Jar',
    category: 'contamination',
    sourceType: 'shallow_well',
    defaultNotes: 'Collected after overnight storm runoff; visible clay suspension and faint earthy odor.',
    imageUrl: '/src/assets/images/specimen_turbid_well_1795853101479.jpg',
    caption: 'Fig. 01 — Unfiltered shallow groundwater jar next to 15 cm field scale.',
  },
  {
    id: 'pipe-leak',
    title: 'Corroded Brass Main Valve Leak',
    category: 'pipe_leak',
    sourceType: 'municipal_main',
    defaultNotes: 'Steady pressurized stream escaping below shutoff collar along sidewalk curb.',
    imageUrl: '/src/assets/images/specimen_pipe_leak_1795853102347.jpg',
    caption: 'Fig. 02 — Pressurized distribution joint showing active thread-seal failure.',
  },
  {
    id: 'algal-runoff',
    title: 'Eutrophic Canal Algal Swirl',
    category: 'algal_bloom',
    sourceType: 'surface_canal',
    defaultNotes: 'Blue-green surface film accumulating along concrete irrigation embankment.',
    imageUrl: '/src/assets/images/specimen_algal_runoff_1795853103081.jpg',
    caption: 'Fig. 03 — Cyanobacterial surface bloom bordering stagnant littoral reeds.',
  },
];

export const SEEDED_WATERSHED_REPORTS: WaterReportRecord[] = [
  {
    id: 'seed-salt-river-turbidity',
    authorUid: 'hydrotrace-field-network',
    authorName: 'Watershed Field Station 04',
    category: 'contamination',
    title: 'Post-Monsoon Canal Siltation Spike',
    description:
      'Elevated suspended clay observed along lower Tempe diversion channel following upstream storm surge. Coagulation pre-treatment advised before intake.',
    severity: 'advisory',
    status: 'verified',
    latitude: 33.431,
    longitude: -111.94,
    locationLabel: 'Tempe Town Lake Diversion, AZ',
    estimatedMetricLabel: '~34 NTU Turbidity',
    nasaWetnessContext: 'NASA Profile Moisture 31% · -8% Seasonal Deficit',
    verificationCount: 6,
    isSeededBaseline: true,
  },
  {
    id: 'seed-phoenix-main-leak',
    authorUid: 'hydrotrace-field-network',
    authorName: 'Civic Pipe Watch',
    category: 'pipe_leak',
    title: 'Pressurized Irrigation Valve Seepage',
    description:
      'Continuous thread-joint discharge observed at neighborhood lateral riser. Estimated 190 L/day preventable loss in high-evaporation zone.',
    severity: 'critical',
    status: 'reported',
    latitude: 33.462,
    longitude: -112.088,
    locationLabel: 'Midtown Lateral 7th Ave, Phoenix',
    estimatedMetricLabel: '~190 L/day Loss',
    nasaWetnessContext: 'NASA Profile Moisture 27% · Low Soil Recharge',
    verificationCount: 4,
    isSeededBaseline: true,
  },
  {
    id: 'seed-bengaluru-bellandur-bloom',
    authorUid: 'hydrotrace-field-network',
    authorName: 'Cauvery Citizen Lab',
    category: 'algal_bloom',
    title: 'Shoreline Cyanobacteria Aggregation',
    description:
      'Dense blue-green surface scum noted near east weir inlet. Elevated nutrient runoff suspected; avoid direct contact or untreated domestic use.',
    severity: 'critical',
    status: 'verified',
    latitude: 12.937,
    longitude: 77.672,
    locationLabel: 'Bellandur East Inlet, Bengaluru',
    estimatedMetricLabel: 'High Microcystin Risk',
    nasaWetnessContext: 'NASA Root Wetness 68% · +11% Monsoon Surplus',
    verificationCount: 11,
    isSeededBaseline: true,
  },
  {
    id: 'seed-bengaluru-safe-kiosk',
    authorUid: 'hydrotrace-field-network',
    authorName: 'Campus Hydro Club',
    category: 'safe_source',
    title: 'Community RO & UV Refill Station',
    description:
      'Publicly accessible drinking-water kiosk verified with <0.4 NTU turbidity, 7.2 pH, and 0.3 mg/L free chlorine residual.',
    severity: 'safe',
    status: 'verified',
    latitude: 12.985,
    longitude: 77.584,
    locationLabel: 'Malleshwaram Civic Refill, Bengaluru',
    estimatedMetricLabel: '0.4 NTU · WHO Pass',
    nasaWetnessContext: 'NASA Root Wetness 64% · Normal Recharge',
    verificationCount: 15,
    isSeededBaseline: true,
  },
  {
    id: 'seed-cape-town-spring',
    authorUid: 'hydrotrace-field-network',
    authorName: 'Table Mountain Stewards',
    category: 'safe_source',
    title: 'Newlands Gravity Spring Tap',
    description:
      'Active public spring tap flowing steadily. Field conductivity and pH checks within potable range; boil recommended for immunocompromised users.',
    severity: 'safe',
    status: 'verified',
    latitude: -33.972,
    longitude: 18.456,
    locationLabel: 'Newlands Spring, Cape Town',
    estimatedMetricLabel: '0.8 NTU · pH 6.9',
    nasaWetnessContext: 'NASA Profile Moisture 48% · Nominal',
    verificationCount: 9,
    isSeededBaseline: true,
  },
];
