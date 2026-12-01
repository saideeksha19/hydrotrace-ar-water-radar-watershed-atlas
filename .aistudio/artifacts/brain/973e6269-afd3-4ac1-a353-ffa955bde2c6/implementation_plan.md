# HydroTrace: NASA-Powered AR Water Radar & Watershed Diagnostics

HydroTrace is an interactive, real-world **UN SDG 6 (Clean Water and Sanitation)** diagnostic and spatial hydrology platform built for the Acodemic X KeebsforWater Global SDG Hackathon. It combines a **live Camera + GPS Augmented Reality (AR) Water-Level Viewfinder** powered by real **NASA satellite & reanalysis hydrology data**, a **multimodal AI Water & Leak Vision Lab**, an **interactive WHO water treatment simulator**, and a **crowdsourced Google Maps watershed ledger**—all styled as a crisp scientific field guide.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> This revised plan adds the **AR Water-Level Camera Viewfinder** powered by live **NASA POWER hydrology data** and GPS/compass orientation, seamlessly integrated with multimodal Gemini diagnostics, Firebase Cloud Firestore, and Google Maps Platform. Upon approval, guided setup will enable **Firebase** and **Google Maps Platform** before application code is built.

- **Confirmed Core Innovation**: Real-time **Location + Camera AR Water Radar** showing where surrounding subsurface moisture, root-zone saturation, and precipitation recharge are **Higher (Surplus)** vs. **Lower (Depletion/Stress)** relative to local seasonal normals using live **NASA POWER API** (`GWETROOT`, `GWETPROF`, `PRECTOTCORR`) spatial sampling.
- **Confirmed SDG 6 Focus**: Directly targets **SDG 6.1** (safe drinking water), **6.3** (contamination & algal/runoff diagnostics), **6.4** (water scarcity & leak quantification), and **6.b** (community participation).
- **Confirmed Interactive Real-World Modules**:
  1. **AR Water Radar (Location + Camera + NASA Data)**: 360° AR HUD showing directional high/low water-level beacons, subsurface saturation depth bars, and one-tap AR camera frame capture for AI inspection.
  2. **Field Vision Lab (Multimodal Gemini AI)**: Diagnoses live camera captures, uploaded sample/leak photos, or built-in field specimens for turbidity risk, pipe leak loss (`L/day`), and remediation steps.
  3. **Water Treatment Engineering Bench**: Interactive 5-stage filtration & disinfection simulator calibrated against WHO potable water limits.
  4. **Watershed Sentinel Map & Briefings**: Live **Google Maps** + **Cloud Firestore** community water-issue reporting paired with **Gemini Search Grounding** local water advisories.
- **Visual Aesthetic**: Crisp editorial and scientific field-guide style (`Fraunces` display serif, `Plus Jakarta Sans` prose, `IBM Plex Mono` tabular measurements on cool mineral paper `#F7F9FB`, with a high-contrast optical HUD inside the live AR viewfinder).

---

## 1. Overview & Core Concept

### The Real-World Problem
Communities, students, and field volunteers cannot "see" groundwater depletion, regional soil moisture deficits, or invisible contamination risks around them. Even when someone spots a leaking pipe, murky well water, or dried soil, they lack live satellite context on where water reserves are critically low versus abundant nearby—and lack tools to diagnose samples, test treatment steps, or alert neighbors.

### How HydroTrace Solves It
1. **See Hidden Water Levels in AR (NASA Data + GPS + Camera)**:
   - Using the device's GPS coordinates (or any searched/preset location for desktop testing) and live camera feed, HydroTrace queries **NASA POWER's open hydrology endpoints** across a multi-directional spatial ring (8 compass bearings: `N, NE, E, SE, S, SW, W, NW` plus local climatology baselines).
   - In the **AR Viewfinder**, floating directional depth beacons dynamically align with the user's compass heading (or an interactive 360° azimuth dial on desktop), clearly indicating **High Water / Recharge Zones** (cobalt/teal surplus depth indicators) and **Low Water / Stress Zones** (amber/crimson deficit indicators) with exact NASA `GWETPROF` saturation percentages, `GWETROOT` root-zone indices, and `mm/day` precipitation anomalies.
2. **Capture & Diagnose Real Samples with Multimodal AI**:
   - Directly from the AR camera (via **"Freeze & Analyze Frame"**) or by uploading/selecting a field specimen, **Gemini AI (`gemini-4-hydrogen`)** inspects visual water turbidity, colorimetric test strips, pipe leaks, or algal blooms and returns structured WHO risk ratings, estimated `L/day` leak loss or `NTU` turbidity, and step-by-step field remediation.
3. **Engineer Safe Drinking Water**:
   - An interactive **5-Stage Treatment Train Simulator** lets users adjust raw source contaminants (`Turbidity`, `pH`, `CFU/100mL`, `Nitrates`) and toggle interventions (*Alum Coagulation*, *Biosand*, *Activated Carbon*, *Solar UV*, *Chlorination*) to observe real-time potability compliance.
4. **Coordinate Community Action on a Live Map**:
   - Users publish geotagged AR captures and field diagnostics onto a shared **Google Maps** watershed map synced with **Cloud Firestore**, verify community reports, and pull live web-grounded regional water advisories.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Top-Level Navigation (3-Zone Single-Row Header)**:
   - Left: `HydroTrace` wordmark.
   - Center: 4 single-line workspace links — `AR Water Radar`, `Field Lab`, `Treatment Sim`, `Watershed Map`.
   - Right: Single `Sign In` / Steward Profile button (Google Sign-In via Firebase Auth; all tools remain immediately testable in guest mode).
2. **Flow A — Interactive AR Water-Level Viewfinder (`AR Water Radar`)**:
   - **Location Lock**: Requests browser GPS (`navigator.geolocation`) on click or defaults smoothly to a selectable coordinate / city preset bar (*Your GPS*, *Phoenix Basin*, *Bengaluru*, *Cape Town*, *London*) so desktop judges can test any region worldwide.
   - **Live Camera + Optical Calibration Fallback**: Activates `getUserMedia` rear/user camera as the full-bleed stage inside a calibrated scientific viewfinder frame. If no camera is available or permission is declined, seamlessly switches to an interactive **360° Field Horizon Viewfinder** (topographic elevation & azimuth grid) so the AR experience remains 100% functional everywhere.
   - **360° Compass & NASA Water Anomaly HUD**:
     - Top azimuth compass tape moves dynamically with mobile `DeviceOrientation` heading OR an interactive horizontal drag/slider (`0°–359°`) on desktop.
     - Floating **AR Depth Beacons** appear in the viewport whenever a compass sector enters the camera's field of view (`±45°`), showing directional label (`NNE · 35 km`), water state (**High Surplus** vs. **Low Deficit**), saturated depth gauge (`74% Profile Moisture · +14% vs Normal`), and tapping any beacon pins an expanded **NASA Hydrological Telemetry Card** with 7-day trend sparklines.
     - Bottom **Subsurface Horizon Meter** visualizes local root-zone (`0–100 cm`) vs. deep-profile water retention (`GWETROOT` & `GWETPROF`) and includes a **"Capture Frame for AI Lab"** button that snapshots the camera canvas directly into the Multimodal Diagnostic Lab.
3. **Flow B — Multimodal Field Vision Lab (`Field Lab`)**:
   - Accepts live AR camera snapshots, local photo uploads, or 3 pre-loaded realistic field specimens (*Turbid Well Sample*, *Pressurized Pipe Leak*, *Algal Runoff*).
   - Calls Express `/api/diagnostics/analyze-sample` and renders a structured **Diagnostic Plate** with risk classification (`Safe`, `Advisory`, `Critical`), quantitative estimates, remediation checklist, and **"Publish to Watershed Map"**.
4. **Flow C — Water Treatment Engineering Bench (`Treatment Sim`)**:
   - Left parameter rail with raw source presets and precision sliders (`Turbidity NTU`, `pH`, `Pathogens CFU`, `Nitrates mg/L`).
   - Center interactive SVG **5-Stage Treatment Train** displaying live pass/fail compliance against WHO limits and cross-stage dependency warnings (e.g., *High turbidity shields microbes from UV — enable Biosand or Coagulation first*).
5. **Flow D — Live Watershed Map & Local Advisories (`Watershed Map`)**:
   - Interactive **Google Map** (`AdvancedMarkerElement` pins) synced via Firestore `onSnapshot` with a filterable **Field Ledger** (`Contamination`, `Pipe Leaks`, `Algal Runoff`, `Safe Sources`), one-click report verification, click-to-place coordinates, and an integrated **Local Watershed Briefing** search powered by Gemini `googleSearch` grounding.

### Visual Identity & Theme
- **Aesthetic Direction**: Scientific field monograph & hydrological instrument interface, paired with a crisp optical AR HUD inside the viewfinder.
- **Color Palette (60-30-10 Cool Mineral System)**:
  - **60% Canvas (`--background`)**: Cool Mineral Paper (`#F7F9FB`).
  - **30% Structural Surfaces (`--surface`)**: Pure Lab White (`#FFFFFF`) and Pale Slate (`#EEF2F6`) with `1px` hairline borders (`#D8E0E8`).
  - **10% Accents & Semantic Hydrological Scale**:
    - **High / Surplus Water Level**: Deep Hydrological Cobalt (`#0369A1`) & Aquifer Teal (`#0F766E`).
    - **Balanced / Nominal Water Level**: Slate Teal (`#334155`).
    - **Low / Deficit Water Level**: Telemetry Amber (`#B45309`) & Critical Crimson (`#BE123C`), always paired with explicit text labels and directional arrows (`▲ High` / `▼ Low`).
- **Typography (2+1 Font Rule)**:
  - `Fraunces` for editorial serif titles (`text-wrap: balance`), `Plus Jakarta Sans` for UI and prose, and `IBM Plex Mono` (`tabular-nums`) for all coordinates, azimuth degrees, NASA indices, and liters/day figures.
- **Anti-Slop & Restraint**: Zero pill-badge clutter (inline metadata with `·` separators), no decorative pulsing dots, single-level card elevation, `150ms–200ms` transitions on `transform` and `opacity` only, and WCAG AA scrims (`>= 4.5:1`) over camera video in AR mode.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Real Open NASA POWER API Multi-Point Sampling Over Mock Satellite Numbers**
  - *Chosen Approach*: Build an Express endpoint (`/api/nasa/water-radar`) that queries NASA POWER's keyless `daily/point` and `climatology/point` APIs across the user's center coordinate plus 8 surrounding compass bearings (`~0.5°` radius) to compute genuine spatial gradients and historical seasonal anomalies (`More Water` vs. `Low Water`).
  - *Why*: Uses authentic, live NASA MERRA-2 land-surface hydrology data (`GWETROOT`, `GWETPROF`, `PRECTOTCORR`) with zero API-key friction and real geographic variation anywhere on Earth.
  - *Alternatives Considered*: Static mock numbers (violates real-world utility) or authenticated Earthdata granule downloads (too slow for real-time AR interaction).

- **Decision 2: Hybrid Device Orientation + Interactive 360° Desktop Azimuth Control**
  - *Chosen Approach*: Listen to `DeviceOrientationEvent` compass headings on mobile devices while providing a smooth interactive 360° drag/pan compass scrubber and Optical Field Viewfinder fallback on desktop laptops.
  - *Why*: Ensures mobile field testers get true physical compass AR tracking while hackathon judges reviewing on desktops or headless browsers can still pan 360° smoothly, inspect every NASA directional beacon, and test AI camera capture effortlessly.
  - *Alternatives Considered*: Mobile-only `DeviceOrientation` lock (unusable on desktop judging machines).

- **Decision 3: Seamless AR-to-Diagnostic-to-Map Loop**
  - *Chosen Approach*: Let users snapshot any AR camera frame directly into the Gemini Vision Lab, then promote the AI result with one click into a geotagged Firestore report on the Google Map.
  - *Why*: Connects all capabilities into one cohesive real-world workflow instead of four disconnected tabs.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                             HYDROTRACE CLIENT                              │
│                                                                            │
│  ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────┐  │
│  │ GPS & Compass Hook   │  │ Camera Stream /      │  │ FirebaseProvider │  │
│  │ (Geolocation +       │  │ Optical Fallback     │  │ & Maps Provider  │  │
│  │  Azimuth Panning)    │  │ + Frame Snapshotter  │  │                  │  │
│  └──────────┬───────────┘  └──────────┬───────────┘  └────────┬─────────┘  │
│             │                         │                       │            │
│             ▼                         ▼                       ▼            │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                     Top Bar (3-Zone Single-Row Nav)                  │  │
│  └───┬────────────────────┬────────────────────┬────────────────────┬───┘  │
│      │                    │                    │                    │      │
│      ▼                    ▼                    ▼                    ▼      │
│  ┌────────────┐    ┌────────────┐       ┌────────────┐      ┌───────────┐  │
│  │  AR Water  │───►│ Field Lab  │──────►│ Watershed  │      │ Treatment │  │
│  │   Radar    │    │(Vision AI) │       │    Map     │      │    Sim    │  │
│  └─────┬──────┘    └─────┬──────┘       └─────┬──────┘      └───────────┘  │
└────────┼─────────────────┼────────────────────┼────────────────────────────┘
         │ GET /api/nasa/  │ POST /api/         │
         │     water-radar │ diagnostics/       │
         ▼                 ▼ analyze-sample     │
┌─────────────────────────────────────────┐     │
│        Express Backend Server           │     │
│  • NASA POWER Multi-Bearing Aggregator  │     │
│    (Center + 8 Compass Vectors +        │     │
│     Climatology Anomaly Calculation)    │     │
│  • Gemini API Proxy (@google/genai)     │     │
│    - Multimodal Vision Diagnostics      │     │
│    - Search-Grounded Local Briefings    │     │
└────────┬─────────────────┬──────────────┘     │
         │                 │                    │
         ▼                 ▼                    ▼
┌─────────────────┐ ┌──────────────┐   ┌─────────────────────────────────┐
│ NASA POWER API  │ │  Gemini API  │   │  Google Maps + Cloud Firestore  │
│ (MERRA-2 Live   │ │ (gemini-4-   │   │  • Interactive Pins & Clusters  │
│  Soil Moisture  │ │  hydrogen)   │   │  • Live Community Reports       │
│  & Precip Data) │ │              │   │  • Verification & Status Sync   │
└─────────────────┘ └──────────────┘   └─────────────────────────────────┘
```

### Data Model & State
- **NASA Radar Payload (`/api/nasa/water-radar`)**: Center `(lat, lng)`, recent 7-day `PRECTOTCORR` (`mm/day`), `GWETROOT` (`0–1`), `GWETPROF` (`0–1`), 30-year monthly climatology normal, computed anomaly percentage (`+surplus%` / `-deficit%`), and an array of 8 directional sector nodes (`bearingDeg`, `cardinal`, `distanceKm`, `waterLevelState: 'high' | 'normal' | 'low'`, `profileWetnessPct`, `anomalyPct`, `precipMm7d`).
- **AR Viewfinder State**: `cameraActive`, `permissionState`, `headingDeg` (0–359 from compass or manual pan), `selectedSector`, `capturedFrameDataUrl`, and `showSubsurfaceProfile`.
- **Water Report (`/waterReports/{reportId}`)**: `authorUid`, `authorName`, `category`, `title`, `description`, `severity`, `status`, `latitude`, `longitude`, `locationLabel`, `estimatedMetricLabel`, `nasaWetnessContext`, `verificationCount`, and `createdAt`.
- **Treatment Simulation State**: Source parameters (`turbidityNTU`, `phLevel`, `pathogenCFU`, `nitrateMgL`) and 5 stage toggles computing effluent quality against WHO thresholds.

### Interactive Component & State Mapping
- **AR Camera & Compass Projection Layer**: Projects each of the 8 NASA directional nodes into screen coordinates `(x%, y%)` based on angular delta `((bearingDeg - headingDeg + 540) % 360) - 180` within the `±50°` field of view, smoothly animating beacon positions (`transform` only) and updating subsurface moisture bars as the user turns or pans.
- **AR Snapshot Handoff**: Captures the current `<video>` frame onto an offscreen canvas, converts it to base64 JPEG, and routes directly into the **Field Vision Lab** alongside the active NASA coordinate context for enriched AI diagnostics.
- **Watershed Map & Ledger**: Bidirectional pin selection between Google Maps `AdvancedMarker` elements and the Field Ledger list, category filter tabs, and Firestore `onSnapshot` live updates with rule-enforced owner/verification mutations.

### Key Sequences & Integrations
- **NASA POWER Query Pipeline**: Server-side Express route batches center + directional point queries against `https://power.larc.nasa.gov/api/temporal/daily/point` and `climatology/point`, handles `-999` fill values cleanly (e.g., over open ocean), caches responses per rounded coordinate grid (`~15 min` TTL) for snappy panning, and returns explicit error states if NASA upstream is unreachable.
- **Provisioning & Security**: Guided Firebase (Google Auth + Firestore rules/blueprint) and Google Maps Platform setup before code generation, plus server-side `@google/genai` (`gemini-4-hydrogen`) keeping `GEMINI_API_KEY` strictly on the server.
