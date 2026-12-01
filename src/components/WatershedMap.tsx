import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  MapPinPlus,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { buildDemoBriefing, createDemoReport } from '../data/demoMode';
import { SEEDED_WATERSHED_REPORTS } from '../data/fieldBaseline';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  DraftReportFromLab,
  ReportCategory,
  ReportSeverity,
  WaterReportRecord,
  WorkspaceUser,
} from '../types/hydro';

interface WatershedMapProps {
  user: WorkspaceUser | null;
  activeLat: number;
  activeLng: number;
  activeLocationLabel: string;
  draftFromLab: DraftReportFromLab | null;
  onClearDraft: () => void;
  onRequireSignIn: () => void;
  demoMode: boolean;
  demoReports: WaterReportRecord[];
  demoVerifications: Record<string, string[]>;
  onDemoReportSubmit: (report: WaterReportRecord) => void;
  onDemoReportVerify: (reportId: string, verifierUid: string) => void;
  onDemoReportMitigate: (reportId: string) => void;
}

const CATEGORY_LABELS: Record<'all' | ReportCategory, string> = {
  all: 'All Reports',
  contamination: 'Contamination',
  pipe_leak: 'Pipe Leaks',
  algal_bloom: 'Algal Blooms',
  safe_source: 'Safe Sources',
};

function getPinPalette(category: ReportCategory) {
  switch (category) {
    case 'contamination':
      return { bg: '#BE123C', border: '#881337', glyph: 'C' };
    case 'pipe_leak':
      return { bg: '#B45309', border: '#78350F', glyph: 'L' };
    case 'algal_bloom':
      return { bg: '#047857', border: '#064E3B', glyph: 'A' };
    case 'safe_source':
      return { bg: '#0369A1', border: '#075985', glyph: 'S' };
  }
}

const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

function createReportIcon(report: WaterReportRecord, isSelected: boolean): L.DivIcon {
  const palette = getPinPalette(report.category);
  return L.divIcon({
    className: 'ht-leaflet-pin-wrapper',
    html: `<div class="ht-leaflet-pin${isSelected ? ' is-selected' : ''}" style="--pin-bg:${palette.bg};--pin-border:${palette.border};"><span>${palette.glyph}</span></div>`,
    iconSize: [30, 38],
    iconAnchor: [15, 38],
    popupAnchor: [0, -36],
  });
}

function createPendingIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ht-leaflet-pending-wrapper',
    html: '<div class="ht-leaflet-pending" aria-hidden="true"></div>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function buildReportPopup(report: WaterReportRecord): HTMLElement {
  const root = document.createElement('div');
  root.className = 'ht-leaflet-popup';

  const meta = document.createElement('p');
  meta.className = 'ht-leaflet-popup-meta';
  meta.textContent = `${report.category.replace('_', ' ')} Â· ${report.status}`;

  const title = document.createElement('h4');
  title.className = 'ht-leaflet-popup-title';
  title.textContent = report.title;

  const location = document.createElement('p');
  location.className = 'ht-leaflet-popup-loc';
  location.textContent = report.locationLabel;

  const metric = document.createElement('p');
  metric.className = 'ht-leaflet-popup-metric';
  metric.textContent = report.estimatedMetricLabel;

  root.append(meta, title, location, metric);
  return root;
}

export const WatershedMap: React.FC<WatershedMapProps> = ({
  user,
  activeLat,
  activeLng,
  activeLocationLabel,
  draftFromLab,
  onClearDraft,
  onRequireSignIn,
  demoMode,
  demoReports,
  demoVerifications,
  onDemoReportSubmit,
  onDemoReportVerify,
  onDemoReportMitigate,
}) => {
  const [firestoreReports, setFirestoreReports] = useState<WaterReportRecord[]>([]);
  const [filterCategory, setFilterCategory] = useState<'all' | ReportCategory>('all');
  const [selectedReport, setSelectedReport] = useState<WaterReportRecord | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({
    lat: activeLat,
    lng: activeLng,
  });

  // Submission drawer state
  const [showSubmitForm, setShowSubmitForm] = useState<boolean>(false);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formCategory, setFormCategory] = useState<ReportCategory>('contamination');
  const [formSeverity, setFormSeverity] = useState<ReportSeverity>('advisory');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formMetric, setFormMetric] = useState<string>('~25 NTU Turbidity');
  const [formLocationLabel, setFormLocationLabel] = useState<string>(activeLocationLabel);
  const [formLat, setFormLat] = useState<number>(activeLat);
  const [formLng, setFormLng] = useState<number>(activeLng);
  const [formNasaContext, setFormNasaContext] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Local Watershed Briefing (Gemini Search Grounding)
  const [briefingQuery, setBriefingQuery] = useState<string>(activeLocationLabel);
  const [briefingLoading, setBriefingLoading] = useState<boolean>(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);
  const [briefingResult, setBriefingResult] = useState<{
    locationQuery: string;
    briefingText: string;
    sources: { title: string; uri: string }[];
  } | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerRefs = useRef<Map<string, L.Marker>>(new Map());
  const pendingMarkerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    setMapCenter({ lat: activeLat, lng: activeLng });
    setBriefingQuery(activeLocationLabel);
    if (!draftFromLab) {
      setFormLat(activeLat);
      setFormLng(activeLng);
      setFormLocationLabel(activeLocationLabel);
    }
  }, [activeLat, activeLng, activeLocationLabel, draftFromLab]);

  useEffect(() => {
    if (draftFromLab) {
      setShowSubmitForm(true);
      setFormTitle(draftFromLab.title);
      setFormCategory(draftFromLab.category);
      setFormSeverity(draftFromLab.severity);
      setFormDescription(draftFromLab.description);
      setFormMetric(draftFromLab.estimatedMetricLabel);
      setFormLocationLabel(draftFromLab.locationLabel);
      setFormLat(draftFromLab.latitude);
      setFormLng(draftFromLab.longitude);
      setFormNasaContext(draftFromLab.nasaWetnessContext);
    }
  }, [draftFromLab]);

  // Real-time Firestore listener for community waterReports
  useEffect(() => {
    if (demoMode) {
      setFirestoreReports([]);
      return;
    }
    const q = query(
      collection(db, 'waterReports'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const docs: WaterReportRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorUid: String(data.authorUid || ''),
            authorName: String(data.authorName || 'Citizen Steward'),
            category: (data.category as ReportCategory) || 'contamination',
            title: String(data.title || ''),
            description: String(data.description || ''),
            severity: (data.severity as ReportSeverity) || 'advisory',
            status: (data.status as WaterReportRecord['status']) || 'reported',
            latitude: Number(data.latitude || 0),
            longitude: Number(data.longitude || 0),
            locationLabel: String(data.locationLabel || ''),
            estimatedMetricLabel: String(data.estimatedMetricLabel || ''),
            nasaWetnessContext: String(data.nasaWetnessContext || ''),
            verificationCount: Number(data.verificationCount || 0),
            isSeededBaseline: false,
          };
        });
        setFirestoreReports(docs);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'waterReports');
      }
    );
    return () => unsub();
  }, [demoMode]);

  const combinedReports = useMemo(() => {
    const merged = [
      ...(demoMode ? demoReports : firestoreReports),
      ...SEEDED_WATERSHED_REPORTS,
    ];
    if (filterCategory === 'all') return merged;
    return merged.filter((r) => r.category === filterCategory);
  }, [demoMode, demoReports, firestoreReports, filterCategory]);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [mapCenter.lat, mapCenter.lng],
      zoom: 11,
      zoomControl: true,
      worldCopyJump: true,
    });

    L.tileLayer(OSM_TILE_URL, {
      maxZoom: 19,
      attribution: OSM_ATTRIBUTION,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    map.on('click', (event: L.LeafletMouseEvent) => {
      setFormLat(Number(event.latlng.lat.toFixed(5)));
      setFormLng(Number(event.latlng.lng.toFixed(5)));
    });

    const invalidate = () => map.invalidateSize();
    const timer = window.setTimeout(invalidate, 0);
    window.addEventListener('resize', invalidate);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', invalidate);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      pendingMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([mapCenter.lat, mapCenter.lng], map.getZoom(), { animate: true });
  }, [mapCenter]);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;

    layer.clearLayers();
    markerRefs.current.clear();

    combinedReports.forEach((report) => {
      const marker = L.marker([report.latitude, report.longitude], {
        icon: createReportIcon(report, false),
        title: report.title,
        riseOnHover: true,
        keyboard: true,
      });

      marker.bindPopup(buildReportPopup(report), {
        maxWidth: 260,
        closeButton: true,
        autoPan: false,
      });

      marker.on('click', () => {
        setSelectedReport(report);
        setMapCenter({ lat: report.latitude, lng: report.longitude });
      });

      marker.on('popupclose', () => {
        setSelectedReport((prev) => (prev?.id === report.id ? null : prev));
      });

      marker.addTo(layer);
      markerRefs.current.set(report.id, marker);
    });
  }, [combinedReports]);

  useEffect(() => {
    combinedReports.forEach((report) => {
      const marker = markerRefs.current.get(report.id);
      if (!marker) return;
      const isSelected = selectedReport?.id === report.id;
      marker.setIcon(createReportIcon(report, isSelected));
      if (isSelected) {
        marker.openPopup();
      } else {
        marker.closePopup();
      }
    });
  }, [combinedReports, selectedReport]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!pendingMarkerRef.current) {
      pendingMarkerRef.current = L.marker([formLat, formLng], {
        icon: createPendingIcon(),
        interactive: false,
        keyboard: false,
        zIndexOffset: 1000,
      });
    }

    pendingMarkerRef.current.setLatLng([formLat, formLng]);

    if (showSubmitForm) {
      if (!map.hasLayer(pendingMarkerRef.current)) {
        pendingMarkerRef.current.addTo(map);
      }
    } else if (map.hasLayer(pendingMarkerRef.current)) {
      map.removeLayer(pendingMarkerRef.current);
    }
  }, [formLat, formLng, showSubmitForm]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireSignIn();
      return;
    }

    const cleanTitle = formTitle.trim().slice(0, 120);
    const cleanDesc = formDescription.trim().slice(0, 600);
    const cleanLoc = formLocationLabel.trim().slice(0, 120);
    const cleanMetric = formMetric.trim().slice(0, 80);

    if (cleanTitle.length < 3 || cleanDesc.length < 5 || cleanLoc.length < 2) {
      setActionError('Please enter a descriptive title (3+ chars), location, and field notes.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    setActionSuccess(null);

    if (demoMode) {
      const record = createDemoReport(
        {
          title: cleanTitle,
          category: formCategory,
          severity: formSeverity,
          description: cleanDesc,
          estimatedMetricLabel: cleanMetric || 'Field Sample Logged',
          nasaWetnessContext: formNasaContext.slice(0, 160),
          latitude: Number(formLat.toFixed(5)),
          longitude: Number(formLng.toFixed(5)),
          locationLabel: cleanLoc,
        },
        user.uid,
        user.displayName || user.email?.split('@')[0] || 'Demo Steward'
      );
      onDemoReportSubmit(record);
      setActionSuccess('Field report saved to this demo session.');
      setShowSubmitForm(false);
      setFormTitle('');
      setFormDescription('');
      onClearDraft();
      setSubmitting(false);
      return;
    }

    const reportRef = doc(collection(db, 'waterReports'));
    const path = `waterReports/${reportRef.id}`;

    try {
      await setDoc(reportRef, {
        authorUid: user.uid,
        authorName: (user.displayName || user.email?.split('@')[0] || 'Steward').slice(0, 80),
        category: formCategory,
        title: cleanTitle,
        description: cleanDesc,
        severity: formSeverity,
        status: 'reported',
        latitude: Number(formLat.toFixed(5)),
        longitude: Number(formLng.toFixed(5)),
        locationLabel: cleanLoc,
        estimatedMetricLabel: cleanMetric || 'Field Sample Logged',
        nasaWetnessContext: formNasaContext.slice(0, 160),
        verificationCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setActionSuccess('Field report published to the live community watershed atlas.');
      setShowSubmitForm(false);
      setFormTitle('');
      setFormDescription('');
      onClearDraft();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyReport = async (report: WaterReportRecord) => {
    if (report.isSeededBaseline) {
      setActionSuccess('Baseline reference station already verified by regional network.');
      return;
    }
    if (!user) {
      onRequireSignIn();
      return;
    }
    setActionError(null);
    setActionSuccess(null);

    if (demoMode) {
      const verified = demoVerifications[report.id] || [];
      if (verified.includes(user.uid)) {
        setActionError('You have already verified this report in this demo session.');
        return;
      }
      onDemoReportVerify(report.id, user.uid);
      setActionSuccess(`Verified "${report.title}" in this demo session.`);
      return;
    }

    const reportRef = doc(db, 'waterReports', report.id);
    const verifRef = doc(db, 'waterReports', report.id, 'verifications', user.uid);
    const batch = writeBatch(db);

    batch.set(verifRef, {
      reportId: report.id,
      verifierUid: user.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(reportRef, {
      verificationCount: report.verificationCount + 1,
      status: report.verificationCount + 1 >= 1 ? 'verified' : report.status,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setActionSuccess(`Verified "${report.title}".`);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        setActionError('You may have already verified this report or lack permission.');
      } else {
        handleFirestoreError(err, OperationType.WRITE, `waterReports/${report.id}`);
      }
    }
  };

  const handleMarkMitigated = async (report: WaterReportRecord) => {
    if (!user || report.authorUid !== user.uid || report.isSeededBaseline) return;
    if (demoMode) {
      onDemoReportMitigate(report.id);
      setActionError(null);
      setActionSuccess(`Marked "${report.title}" as mitigated in this demo session.`);
      return;
    }
    const reportRef = doc(db, 'waterReports', report.id);
    try {
      await updateDoc(reportRef, {
        status: 'mitigated',
        updatedAt: serverTimestamp(),
      });
      setActionSuccess(`Marked "${report.title}" as mitigated.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `waterReports/${report.id}`);
    }
  };

  const handleRunBriefing = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = briefingQuery.trim();
    if (q.length < 2) return;
    setBriefingLoading(true);
    setBriefingError(null);

    if (demoMode) {
      setBriefingResult(buildDemoBriefing(q));
      setBriefingLoading(false);
      return;
    }

    try {
      const response = await fetch('/api/watershed/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locationQuery: q }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to retrieve local watershed briefing.');
      }
      setBriefingResult(data);
    } catch (err) {
      setBriefingError(
        err instanceof Error ? err.message : 'Unable to fetch local watershed briefing.'
      );
    } finally {
      setBriefingLoading(false);
    }
  };

  return (
    <section className="space-y-6">
      {/* Header & Category Filter Strip */}
      <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#475569]">
            UN SDG 6.b Â· Live Community Reporting &amp; Regional Advisories
          </p>
          <h1 className="text-2xl sm:text-3xl font-serif font-semibold text-[#0F172A] mt-1">
            Watershed Sentinel Map &amp; Field Ledger
          </h1>
          <p className="text-sm text-[#475569] mt-1.5 max-w-2xl leading-relaxed">
            Inspect geotagged contamination alerts, pipe leaks, and verified clean-water stations,
            or click anywhere on the map to pin a new diagnostic finding.
          </p>
          {demoMode && (
            <p className="text-xs text-[#0F766E] mt-1.5">
              Demo ledger: reports and verifications are stored in this browser tab only.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#EEF2F6] rounded-lg">
            {(Object.keys(CATEGORY_LABELS) as ('all' | ReportCategory)[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilterCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterCategory === cat
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowSubmitForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0369A1] text-white rounded-lg hover:bg-[#075985] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MapPinPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showSubmitForm ? 'Close Report Form' : 'Submit Field Report'}</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
          {actionError}
        </div>
      )}
      {actionSuccess && (
        <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
          {actionSuccess}
        </div>
      )}

      {/* Optional Submission Drawer */}
      {showSubmitForm && (
        <form
          onSubmit={handleSubmitReport}
          className="bg-white border border-[#0369A1]/40 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-lg font-serif font-semibold text-[#0F172A]">
                Publish Geotagged Water Report
              </h2>
              <p className="text-xs text-[#475569]">
                Click directly on the map below to adjust coordinates (currently{' '}
                <span className="font-mono tabular-nums">
                  {formLat.toFixed(4)}, {formLng.toFixed(4)}
                </span>
                ).
              </p>
            </div>
            {!user && (
              <button
                type="button"
                onClick={onRequireSignIn}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#0369A1] text-white rounded-md hover:bg-[#075985] cursor-pointer"
              >
                Sign In with Google to Publish
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="rep-title" className="block text-xs font-medium text-[#0F172A] mb-1">
                Report Title
              </label>
              <input
                id="rep-title"
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Cloudy tap sediment near 4th St"
                className="w-full px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="rep-cat" className="block text-xs font-medium text-[#0F172A] mb-1">
                Issue Category
              </label>
              <select
                id="rep-cat"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as ReportCategory)}
                className="w-full px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg"
              >
                <option value="contamination">Contamination / Turbidity</option>
                <option value="pipe_leak">Pipe or Main Leak</option>
                <option value="algal_bloom">Algal Bloom / Runoff</option>
                <option value="safe_source">Verified Safe Refill / Tap</option>
              </select>
            </div>

            <div>
              <label htmlFor="rep-sev" className="block text-xs font-medium text-[#0F172A] mb-1">
                Severity Tier
              </label>
              <select
                id="rep-sev"
                value={formSeverity}
                onChange={(e) => setFormSeverity(e.target.value as ReportSeverity)}
                className="w-full px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg"
              >
                <option value="safe">Safe / Verified</option>
                <option value="advisory">Advisory</option>
                <option value="critical">Critical</option>
              </select>
            </div>

            <div>
              <label htmlFor="rep-loc" className="block text-xs font-medium text-[#0F172A] mb-1">
                Location Name
              </label>
              <input
                id="rep-loc"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={formLocationLabel}
                onChange={(e) => setFormLocationLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="rep-metric" className="block text-xs font-medium text-[#0F172A] mb-1">
                Estimated Metric (NTU / L per day / pH)
              </label>
              <input
                id="rep-metric"
                type="text"
                required
                maxLength={80}
                value={formMetric}
                onChange={(e) => setFormMetric(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="rep-desc" className="block text-xs font-medium text-[#0F172A] mb-1">
                Field Description
              </label>
              <input
                id="rep-desc"
                type="text"
                required
                minLength={5}
                maxLength={600}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Observed water clarity, odor, or leak rate..."
                className="w-full px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowSubmitForm(false);
                onClearDraft();
              }}
              className="px-4 py-2 text-xs font-medium text-[#475569] bg-[#EEF2F6] rounded-lg hover:text-[#0F172A] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59] disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Publish to Firestore Map</span>
            </button>
          </div>
        </form>
      )}

      {/* Split Map & Field Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Leaflet / OpenStreetMap Canvas */}
        <div className="lg:col-span-7 bg-white border border-[#D8E0E8] rounded-xl overflow-hidden flex flex-col">
          <div className="h-[460px] w-full relative bg-[#EEF2F6]">
            <div
              ref={mapContainerRef}
              className="ht-leaflet-map h-full w-full"
              role="application"
              aria-label="Interactive OpenStreetMap watershed report map. Click to choose report coordinates."
            />
          </div>

          <div className="px-4 py-2.5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
            <div className="flex items-center gap-4 font-mono text-[11px]">
              <span className="text-rose-700">C Contamination</span>
              <span className="text-amber-700">L Pipe Leak</span>
              <span className="text-emerald-700">A Algal Bloom</span>
              <span className="text-[#0369A1]">S Safe Source</span>
            </div>
            <span className="font-mono text-[11px] tabular-nums">
              {combinedReports.length} active pins Â· OpenStreetMap
            </span>
          </div>
        </div>

        {/* Filterable Field Ledger */}
        <div className="lg:col-span-5 bg-white border border-[#D8E0E8] rounded-xl p-5 flex flex-col max-h-[505px]">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-base font-semibold text-[#0F172A]">Community Field Ledger</h2>
            <span className="text-xs font-mono text-[#475569] tabular-nums">
              {firestoreReports.length} live Â· {SEEDED_WATERSHED_REPORTS.length} baseline
            </span>
          </div>

          <div className="divide-y divide-[#EEF2F6] overflow-y-auto flex-1 pr-1 mt-2">
            {combinedReports.map((report) => {
              const isSelected = selectedReport?.id === report.id;
              const isAuthor = Boolean(user && report.authorUid === user.uid);

              return (
                <div
                  key={report.id}
                  className={`py-3.5 px-2.5 rounded-lg transition-colors ${
                    isSelected ? 'bg-sky-50/70' : 'hover:bg-[#F7F9FB]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedReport(report);
                      setMapCenter({ lat: report.latitude, lng: report.longitude });
                    }}
                    className="w-full text-left cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#475569]">
                      <span>
                        {report.category.replace('_', ' ')} Â· {report.status}
                      </span>
                      <span className="tabular-nums text-[#0369A1] font-semibold">
                        {report.estimatedMetricLabel}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#0F172A] mt-1">{report.title}</h3>
                    <p className="text-xs text-[#475569] mt-1 leading-relaxed line-clamp-2">
                      {report.description}
                    </p>
                  </button>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] font-mono text-[#475569] truncate">
                      {report.locationLabel}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleVerifyReport(report)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#EEF2F6] text-[#0F172A] rounded hover:bg-[#DCE4EE] cursor-pointer"
                      >
                        <ShieldCheck className="w-3 h-3 text-[#0F766E]" />
                        <span className="tabular-nums">Verify ({report.verificationCount})</span>
                      </button>

                      {isAuthor && report.status !== 'mitigated' && !report.isSeededBaseline && (
                        <button
                          type="button"
                          onClick={() => handleMarkMitigated(report)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-50 text-teal-900 border border-teal-200 rounded hover:bg-teal-100 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Mitigated</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Gemini Search-Grounded Local Watershed Briefing */}
      <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#475569]">GROQ AI | REGIONAL CONTEXT · NOT LIVE-VERIFIED</p>
            <h2 className="text-xl font-serif font-semibold text-[#0F172A] mt-0.5">
              Regional Water Quality &amp; Drought Briefing
            </h2>
          </div>

          <form onSubmit={handleRunBriefing} className="flex items-center gap-2 w-full md:w-auto">
            <input
              type="text"
              value={briefingQuery}
              onChange={(e) => setBriefingQuery(e.target.value)}
              placeholder="Enter city, basin, or utility..."
              className="flex-1 md:w-72 px-3 py-2 text-sm bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg focus:outline-2 focus:outline-[#0369A1]"
            />
            <button
              type="submit"
              disabled={briefingLoading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F172A] text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {briefingLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Generate Briefing</span>
            </button>
          </form>
        </div>

        {briefingError && (
          <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
            {briefingError}
          </div>
        )}

        {briefingResult && (
          <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 text-sm text-[#0F172A] leading-relaxed whitespace-pre-line">
              {briefingResult.briefingText}
            </div>
            <div className="lg:col-span-4 space-y-2">
              <p className="text-xs font-mono text-[#475569]">SOURCE STATUS</p>
              {briefingResult.sources.length > 0 ? (
                <ul className="space-y-2">
                  {briefingResult.sources.map((src, i) => (
                    <li key={i}>
                      <a
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start gap-2 p-2.5 rounded-lg bg-[#F7F9FB] border border-[#E2E8F0] hover:border-[#0369A1] text-xs text-[#0369A1] transition-colors"
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="line-clamp-2 flex-1">{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#475569]">This AI-generated briefing has not been verified against live public advisories.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

