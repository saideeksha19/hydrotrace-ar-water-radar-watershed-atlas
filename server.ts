import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(error: unknown, fallbackPrefix: string): { status: number; message: string } {
  if (!(error instanceof Error)) {
    return { status: 502, message: `${fallbackPrefix}.` };
  }
  const raw = error.message || '';
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429')) {
    return {
      status: 429,
      message: `${fallbackPrefix}: Gemini API rate limit or quota reached. Please wait a moment or check your Gemini API quota.`,
    };
  }
  try {
    const parsed = JSON.parse(raw);
    const innerMsg = parsed?.error?.message;
    if (typeof innerMsg === 'string' && innerMsg.trim()) {
      return { status: 502, message: `${fallbackPrefix}: ${innerMsg.trim()}` };
    }
  } catch {
    // raw message is already plain text
  }
  return { status: 502, message: `${fallbackPrefix}: ${raw}` };
}

// ---------------------------------------------------------------------------
// NASA POWER Hydrology Radar Cache & Multi-Bearing Fetcher
// ---------------------------------------------------------------------------

interface CachedRadarEntry {
  expiresAt: number;
  payload: unknown;
}

const nasaRadarCache = new Map<string, CachedRadarEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000;

const COMPASS_VECTORS = [
  { cardinal: 'N', bearingDeg: 0, dLat: 0.55, dLng: 0 },
  { cardinal: 'NE', bearingDeg: 45, dLat: 0.39, dLng: 0.39 },
  { cardinal: 'E', bearingDeg: 90, dLat: 0, dLng: 0.55 },
  { cardinal: 'SE', bearingDeg: 135, dLat: -0.39, dLng: 0.39 },
  { cardinal: 'S', bearingDeg: 180, dLat: -0.55, dLng: 0 },
  { cardinal: 'SW', bearingDeg: 225, dLat: -0.39, dLng: -0.39 },
  { cardinal: 'W', bearingDeg: 270, dLat: 0, dLng: -0.55 },
  { cardinal: 'NW', bearingDeg: 315, dLat: 0.39, dLng: -0.39 },
] as const;

function formatNasaDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function extractValidSeries(series: Record<string, number> | undefined): { date: string; value: number }[] {
  if (!series) return [];
  return Object.entries(series)
    .filter(([, val]) => typeof val === 'number' && val > -900)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

async function fetchNasaDailyPoint(lat: number, lng: number, startStr: string, endStr: string) {
  const url =
    `https://power.larc.nasa.gov/api/temporal/daily/point` +
    `?parameters=GWETROOT,GWETPROF,GWETTOP,PRECTOTCORR,EVLAND,T2M,RH2M` +
    `&community=AG` +
    `&longitude=${lng.toFixed(4)}` +
    `&latitude=${lat.toFixed(4)}` +
    `&start=${startStr}&end=${endStr}&format=JSON`;

  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) {
    throw new Error(`NASA POWER daily endpoint returned HTTP ${response.status}`);
  }
  return response.json();
}

async function fetchNasaClimatologyPoint(lat: number, lng: number) {
  const url =
    `https://power.larc.nasa.gov/api/temporal/climatology/point` +
    `?parameters=GWETROOT,GWETPROF,PRECTOTCORR` +
    `&community=AG` +
    `&longitude=${lng.toFixed(4)}` +
    `&latitude=${lat.toFixed(4)}` +
    `&format=JSON`;

  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!response.ok) {
    throw new Error(`NASA POWER climatology endpoint returned HTTP ${response.status}`);
  }
  return response.json();
}

async function fetchRiverDischargePoint(
  lat: number,
  lng: number
): Promise<{ elevationM: number | null; riverDischargeM3s: number | null }> {
  try {
    const url =
      `https://flood-api.open-meteo.com/v1/flood` +
      `?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&daily=river_discharge&forecast_days=1`;
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return { elevationM: null, riverDischargeM3s: null };
    const data = await response.json();
    const discharge = data?.daily?.river_discharge?.[0];
    const elev = data?.elevation;
    return {
      elevationM: typeof elev === 'number' ? Math.round(elev) : null,
      riverDischargeM3s: typeof discharge === 'number' ? Number(discharge.toFixed(1)) : null,
    };
  } catch {
    return { elevationM: null, riverDischargeM3s: null };
  }
}

const MONTH_KEYS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

app.get('/api/nasa/water-radar', async (req: Request, res: Response) => {
  try {
    const rawLat = Number(req.query.lat);
    const rawLng = Number(req.query.lng);

    if (
      !Number.isFinite(rawLat) ||
      !Number.isFinite(rawLng) ||
      rawLat < -85 ||
      rawLat > 85 ||
      rawLng < -180 ||
      rawLng > 180
    ) {
      res.status(400).json({ error: 'Valid latitude (-85..85) and longitude (-180..180) are required.' });
      return;
    }

    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cacheKey = `${rawLat.toFixed(2)},${rawLng.toFixed(2)}`;
    const cached = nasaRadarCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.json({ ...(cached.payload as Record<string, unknown>), cacheHit: true });
      return;
    }

    const endDate = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000);
    const startDate = new Date(endDate.getTime() - 13 * 24 * 60 * 60 * 1000);
    const startStr = formatNasaDate(startDate);
    const endStr = formatNasaDate(endDate);
    const monthKey = MONTH_KEYS[endDate.getUTCMonth()];

    const sectorCoords = COMPASS_VECTORS.map((vec) => {
      const sLat = Math.max(-84, Math.min(84, rawLat + vec.dLat));
      let sLng = rawLng + vec.dLng / Math.max(0.35, Math.cos((rawLat * Math.PI) / 180));
      if (sLng > 180) sLng -= 360;
      if (sLng < -180) sLng += 360;
      return { ...vec, lat: sLat, lng: sLng };
    });

    const [centerDaily, centerClim, centerHydro, sectorDailies, sectorHydros] = await Promise.all([
      fetchNasaDailyPoint(rawLat, rawLng, startStr, endStr),
      fetchNasaClimatologyPoint(rawLat, rawLng).catch(() => null),
      fetchRiverDischargePoint(rawLat, rawLng),
      Promise.all(
        sectorCoords.map((s) =>
          fetchNasaDailyPoint(s.lat, s.lng, startStr, endStr).catch(() => null)
        )
      ),
      Promise.all(sectorCoords.map((s) => fetchRiverDischargePoint(s.lat, s.lng))),
    ]);

    const centerParams = centerDaily?.properties?.parameter || {};
    const centerProfSeries = extractValidSeries(centerParams.GWETPROF);
    const centerRootSeries = extractValidSeries(centerParams.GWETROOT);
    const centerTopSeries = extractValidSeries(centerParams.GWETTOP);
    const centerPrecipSeries = extractValidSeries(centerParams.PRECTOTCORR);
    const centerEvapSeries = extractValidSeries(centerParams.EVLAND);
    const centerTempSeries = extractValidSeries(centerParams.T2M);
    const centerRhSeries = extractValidSeries(centerParams.RH2M);

    if (centerProfSeries.length === 0 && centerRootSeries.length === 0) {
      res.status(422).json({
        error:
          'NASA POWER land-surface groundwater & soil moisture data is unavailable at these coordinates (likely open ocean or polar ice). Select a land watershed coordinate.',
      });
      return;
    }

    const latestProf = centerProfSeries.at(-1)?.value ?? centerRootSeries.at(-1)?.value ?? 0.4;
    const latestRoot = centerRootSeries.at(-1)?.value ?? latestProf;
    const latestTop = centerTopSeries.at(-1)?.value ?? latestRoot;
    const latestTempC = centerTempSeries.at(-1)?.value;
    const latestRhPct = centerRhSeries.at(-1)?.value;
    const precip7d = centerPrecipSeries.slice(-7).reduce((sum, pt) => sum + pt.value, 0);
    const evapAvg =
      centerEvapSeries.length > 0
        ? Number(
            (
              centerEvapSeries.slice(-7).reduce((s, p) => s + p.value, 0) /
              Math.min(7, centerEvapSeries.length)
            ).toFixed(2)
          )
        : null;

    const centerElevationM =
      centerHydro.elevationM ??
      (typeof centerDaily?.geometry?.coordinates?.[2] === 'number'
        ? Math.round(centerDaily.geometry.coordinates[2])
        : null);

    const climProfRaw = centerClim?.properties?.parameter?.GWETPROF?.[monthKey];
    const climRootRaw = centerClim?.properties?.parameter?.GWETROOT?.[monthKey];
    const climProfNormal =
      typeof climProfRaw === 'number' && climProfRaw > -900 ? climProfRaw : latestProf;
    const climRootNormal =
      typeof climRootRaw === 'number' && climRootRaw > -900 ? climRootRaw : latestRoot;

    const centerAnomalyPct = Math.round((latestProf - climProfNormal) * 100);

    const sectors = sectorCoords.map((vec, idx) => {
      const data = sectorDailies[idx];
      const hydro = sectorHydros[idx];
      const params = data?.properties?.parameter || {};
      const profSeries = extractValidSeries(params.GWETPROF);
      const rootSeries = extractValidSeries(params.GWETROOT);
      const topSeries = extractValidSeries(params.GWETTOP);
      const precipSeries = extractValidSeries(params.PRECTOTCORR);

      const hasLandData = profSeries.length > 0 || rootSeries.length > 0;
      const prof = profSeries.at(-1)?.value ?? rootSeries.at(-1)?.value ?? latestProf;
      const root = rootSeries.at(-1)?.value ?? prof;
      const top = topSeries.at(-1)?.value ?? root;
      const secPrecip7d = precipSeries.slice(-7).reduce((sum, pt) => sum + pt.value, 0);

      const profileWetnessPct = Math.round(prof * 100);
      const rootWetnessPct = Math.round(root * 100);
      const surfaceWetnessPct = Math.round(top * 100);
      const anomalyVsNormalPct = Math.round((prof - climProfNormal) * 100);
      const deltaVsCenterPct = Math.round((prof - latestProf) * 100);

      let waterLevelState: 'high' | 'normal' | 'low' = 'normal';
      if (anomalyVsNormalPct >= 4 || deltaVsCenterPct >= 3 || profileWetnessPct >= 64) {
        waterLevelState = 'high';
      } else if (anomalyVsNormalPct <= -4 || deltaVsCenterPct <= -3 || profileWetnessPct <= 34) {
        waterLevelState = 'low';
      }

      const sectorElev =
        hydro.elevationM ??
        (typeof data?.geometry?.coordinates?.[2] === 'number'
          ? Math.round(data.geometry.coordinates[2])
          : null);
      const elevDropBonus =
        centerElevationM !== null && sectorElev !== null && sectorElev < centerElevationM
          ? Math.min(12, Math.round((centerElevationM - sectorElev) / 25))
          : 0;
      const dischargeBonus =
        hydro.riverDischargeM3s && hydro.riverDischargeM3s > 10
          ? Math.min(18, Math.round(Math.log10(hydro.riverDischargeM3s) * 8))
          : 0;

      const waterFinderScore = hasLandData ? Math.min(100, Math.round(profileWetnessPct * 0.65 + rootWetnessPct * 0.25 + elevDropBonus + dischargeBonus)) : 0;

      return {
        cardinal: vec.cardinal,
        bearingDeg: vec.bearingDeg,
        lat: Number(vec.lat.toFixed(4)),
        lng: Number(vec.lng.toFixed(4)),
        distanceKm: haversineKm(rawLat, rawLng, vec.lat, vec.lng),
        hasLandData,
        surfaceWetnessPct,
        profileWetnessPct,
        rootWetnessPct,
        precipMm7d: Number(secPrecip7d.toFixed(1)),
        anomalyVsNormalPct,
        deltaVsCenterPct,
        elevationM: sectorElev,
        riverDischargeM3s: hydro.riverDischargeM3s,
        waterFinderScore,
        waterLevelState,
        trend7d: profSeries.slice(-7).map((pt) => ({
          date: `${pt.date.slice(4, 6)}/${pt.date.slice(6, 8)}`,
          wetnessPct: Math.round(pt.value * 100),
        })),
      };
    });

    const observedSectors = sectors.filter((sector) => sector.hasLandData);
    if (observedSectors.length === 0) {
      res.status(422).json({
        error: 'No valid NASA land-moisture observations are available for the surrounding sectors.',
      });
      return;
    }
    const sortedBest = [...observedSectors].sort((a, b) => b.waterFinderScore - a.waterFinderScore);
    const best = sortedBest[0];
    const driest = [...observedSectors].sort((a, b) => a.profileWetnessPct - b.profileWetnessPct)[0];

    const reasonParts: string[] = [
      `${best.profileWetnessPct}% modelled soil-profile wetness`,
    ];
    if (best.riverDischargeM3s !== null && best.riverDischargeM3s > 5) {
      reasonParts.push(`${best.riverDischargeM3s} mÂ³/s basin runoff`);
    }
    if (
      centerElevationM !== null &&
      best.elevationM !== null &&
      best.elevationM < centerElevationM - 10
    ) {
      reasonParts.push(`${centerElevationM - best.elevationM} m lower valley drainage`);
    } else if (best.precipMm7d > 2) {
      reasonParts.push(`${best.precipMm7d} mm recent rainfall`);
    }

    const centerProfPct = Math.round(latestProf * 100);
    const localVerdict =
      centerProfPct >= 62
        ? `High modelled soil moisture (${centerProfPct}% profile wetness). This is not a measured groundwater level or proof of aquifer recharge.`
        : centerProfPct >= 40
          ? `Moderate modelled soil moisture (${centerProfPct}% profile wetness). Verify local water conditions with field measurements.`
          : `Low modelled soil moisture (${centerProfPct}% profile wetness). This does not prove depleted groundwater. ${best.cardinal} has the highest observed sector moisture score in this assessment.`;

    const payload = {
      source: 'NASA POWER Free Open API (MERRA-2 / GEOS-IT)',
      syncedAtIso: new Date().toISOString(),
      cacheHit: false,
      observationWindow: {
        start: startStr,
        end: endStr,
        latestDate: centerProfSeries.at(-1)?.date ?? endStr,
      },
      center: {
        lat: Number(rawLat.toFixed(4)),
        lng: Number(rawLng.toFixed(4)),
        elevationM: centerElevationM,
        riverDischargeM3s: centerHydro.riverDischargeM3s,
        surfaceWetnessPct: Math.round(latestTop * 100),
        rootWetnessPct: Math.round(latestRoot * 100),
        profileWetnessPct: centerProfPct,
        climatologyNormalPct: Math.round(climProfNormal * 100),
        rootClimatologyNormalPct: Math.round(climRootNormal * 100),
        anomalyPct: centerAnomalyPct,
        precipMm7d: Number(precip7d.toFixed(1)),
        evapFluxAvg: evapAvg,
        airTempC: typeof latestTempC === 'number' ? Number(latestTempC.toFixed(1)) : null,
        relHumidityPct: typeof latestRhPct === 'number' ? Math.round(latestRhPct) : null,
        waterLevelState:
          centerAnomalyPct >= 4 || centerProfPct >= 64
            ? 'high'
            : centerAnomalyPct <= -4 || centerProfPct <= 34
              ? 'low'
              : 'normal',
        trend7d: centerProfSeries.slice(-7).map((pt, i) => ({
          date: `${pt.date.slice(4, 6)}/${pt.date.slice(6, 8)}`,
          wetnessPct: Math.round(pt.value * 100),
          precipMm: Number((centerPrecipSeries.slice(-7)[i]?.value ?? 0).toFixed(1)),
        })),
      },
      waterFinderSummary: {
        bestCardinal: best.cardinal,
        bestBearingDeg: best.bearingDeg,
        bestDistanceKm: best.distanceKm,
        bestProfileWetnessPct: best.profileWetnessPct,
        bestReason: reasonParts.join(' Â· '),
        driestCardinal: driest.cardinal,
        driestBearingDeg: driest.bearingDeg,
        localGroundwaterVerdict: localVerdict,
      },
      sectors,
    };

    nasaRadarCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });

    res.json(payload);
  } catch (error) {
    console.error('NASA POWER fetch error:', error);
    res.status(502).json({
      error:
        error instanceof Error
          ? `Failed to retrieve live NASA water data: ${error.message}`
          : 'Failed to retrieve live NASA water data.',
    });
  }
});

// ---------------------------------------------------------------------------
// Gemini Maps-Grounded Nearby Water Sources Finder (Where Water Can Be Found)
// ---------------------------------------------------------------------------

app.post('/api/watershed/nearby-water', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }

  try {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Valid latitude and longitude are required.' });
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents:
        'List the nearest real rivers, lakes, reservoirs, springs, or public drinking-water sources around these coordinates, stating approximate direction and distance so a field user knows where surface or potable water can be found.',
      config: {
        tools: [{ googleMaps: {} }],
        toolConfig: {
          retrievalConfig: {
            latLng: {
              latitude: lat,
              longitude: lng,
            },
          },
        },
      },
    });

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const places: { title: string; uri: string }[] = [];
    const seen = new Set<string>();

    for (const chunk of chunks) {
      const uri = chunk?.maps?.uri;
      const title = chunk?.maps?.title;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        places.push({ title: title || 'Water Location', uri });
      }
    }

    res.json({
      summaryText: response.text ?? 'No nearby water locations returned.',
      places: places.slice(0, 8),
    });
  } catch (error) {
    console.error('Nearby water search error:', error);
    const formatted = formatGeminiError(error, 'Nearby water source lookup failed');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---------------------------------------------------------------------------
// Gemini Multimodal Water & Leak Vision Diagnostics
// ---------------------------------------------------------------------------

app.post('/api/diagnostics/analyze-sample', async (req: Request, res: Response) => {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    res.status(503).json({ error: 'Groq API key is not configured. Check .env.local.' });
    return;
  }

  try {
    const { imageBase64, mimeType, notes, sourceType, nasaContext } = req.body ?? {};

    if (typeof imageBase64 !== 'string' || imageBase64.length < 32) {
      res.status(400).json({ error: 'A valid water sample or infrastructure image is required.' });
      return;
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const safeMime =
      typeof mimeType === 'string' && /^image\/(jpeg|png|webp|gif)$/i.test(mimeType)
        ? mimeType
        : 'image/jpeg';

    const hasSourceType =
      typeof sourceType === 'string' && sourceType.trim() && sourceType !== 'auto_detect';

    const hasNotes = typeof notes === 'string' && notes.trim().length > 0;

    const promptText = [
      'You are a field hydrologist and municipal water quality engineer supporting UN SDG 6.',
      'Analyze the uploaded image. Identify whether it shows a water sample, river, pond, test strip, leaking pipe, valve, or surface runoff.',
      'Provide careful visual observations. Never claim that water is safe to drink based only on an image.',
      'Do not invent laboratory measurements, chemical concentrations, or numerical water-quality readings.',
      'Return ONLY a valid JSON object with these exact fields:',
      'sampleTitle: concise scientific title.',
      'category: contamination, pipe_leak, algal_bloom, or safe_source.',
      'severity: safe, advisory, or critical.',
      'confidencePct: integer between 40 and 98.',
      'estimatedMetricLabel: describe a visual observation, not a fabricated measurement.',
      'sdgTarget: relevant UN SDG 6 target.',
      'primaryFinding: two sentences describing visible evidence and limitations.',
      'whoStandardComparison: explain that WHO compliance cannot be established from an image alone.',
      'visualSignals: array of exactly 3 visible cues.',
      'remediationSteps: array of exactly 3 practical actions.',
      hasSourceType ? `Reported source type: ${String(sourceType).slice(0, 80)}` : 'Identify the source type from the image.',
      hasNotes ? `Field notes: ${String(notes).slice(0, 400)}` : '',
      `NASA context: ${String(nasaContext || 'Not attached').slice(0, 200)}`
    ].filter(Boolean).join('\n');

    const groqResponse = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'qwen/qwen3.8-27b',
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: promptText },
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${safeMime};base64,${cleanBase64}`
                  }
                }
              ]
            }
          ]
        })
      }
    );

    const result = await groqResponse.json() as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };

    if (!groqResponse.ok) {
      const message = result.error?.message || 'Groq API request failed.';
      res.status(groqResponse.status === 429 ? 429 : 502).json({ error: message });
      return;
    }

    const responseText = result.choices?.[0]?.message?.content;

    if (!responseText) {
      res.status(502).json({ error: 'Groq returned an empty analysis.' });
      return;
    }

    const parsed = JSON.parse(responseText);
    res.json(parsed);

  } catch (error) {
    console.error('Groq sample analysis error:', error);
    res.status(502).json({
      error: error instanceof Error ? error.message : 'Image diagnosis failed.'
    });
  }
});

// ---------------------------------------------------------------------------// Gemini Search-Grounded Local Watershed Briefing
// ---------------------------------------------------------------------------

app.post('/api/watershed/briefing', async (req: Request, res: Response) => {
  const apiKey = process.env.GROQ_API_KEY;

  if (!apiKey) {
    res.status(503).json({ error: 'Groq API key is not configured. Check .env.local.' });
    return;
  }

  try {
    const locationQuery = String(req.body?.locationQuery || '').trim().slice(0, 140);

    if (locationQuery.length < 2) {
      res.status(400).json({ error: 'Please provide a city, river basin, or watershed name.' });
      return;
    }

    const prompt = [
      'You are a careful water-resource information assistant supporting UN SDG 6.',
      `Prepare a concise regional water briefing for: ${locationQuery}.`,
      'Use exactly these three sections:',
      '1. Current Water Supply & Drought Stress',
      '2. Water Quality & Runoff Considerations',
      '3. Conservation & Community Resources',
      'Keep the response under 240 words.',
      'Important accuracy rules:',
      'Do not claim to have searched the web or accessed live advisories.',
      'Do not invent current reservoir levels, rainfall, contamination measurements, utility contacts, or government announcements.',
      'Clearly distinguish general regional context from verified current conditions.',
      'State that current local advisories and water quality must be checked with official authorities.',
      'Give practical conservation suggestions where appropriate.'
    ].join('\n');

    const groqResponse = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'qwen/qwen3.8-27b',
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }]
        })
      }
    );

    const result = await groqResponse.json() as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };

    if (!groqResponse.ok) {
      const message = result.error?.message || 'Groq API request failed.';
      res.status(groqResponse.status === 429 ? 429 : 502).json({ error: message });
      return;
    }

    const briefingText = result.choices?.[0]?.message?.content?.trim();

    if (!briefingText) {
      res.status(502).json({ error: 'Groq returned an empty briefing.' });
      return;
    }

    res.json({
      locationQuery,
      briefingText,
      sources: [],
      verificationStatus: "UNVERIFIED",
      generatedBy: "Groq AI",
      disclaimer: "AI-generated regional information. Not independently verified against live public advisories."
    });

  } catch (error) {
    console.error('Groq watershed briefing error:', error);
    res.status(502).json({
      error: error instanceof Error ? error.message : 'Watershed briefing failed.'
    });
  }
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Production Static Hosting
// ---------------------------------------------------------------------------

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HydroTrace server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HydroTrace server:', err);
  process.exit(1);
});


