import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Compass, FlaskConical, LogIn, LogOut, MapPin, ScanEye, Sparkles } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScrollStoryLanding } from './components/ScrollStoryLanding';

const ArWaterRadar = lazy(() =>
  import('./components/ArWaterRadar').then((module) => ({ default: module.ArWaterRadar }))
);
const FieldVisionLab = lazy(() =>
  import('./components/FieldVisionLab').then((module) => ({ default: module.FieldVisionLab }))
);
const TreatmentSimulator = lazy(() =>
  import('./components/TreatmentSimulator').then((module) => ({ default: module.TreatmentSimulator }))
);
const WatershedMap = lazy(() =>
  import('./components/WatershedMap').then((module) => ({ default: module.WatershedMap }))
);
import {
  buildDemoRadarData,
  DEMO_USER,
  loadDemoState,
  saveDemoState,
  type DemoState,
} from './data/demoMode';
import {
  auth,
  connectLiveFirebase,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  DraftReportFromLab,
  NasaWaterRadarData,
  WaterReportRecord,
  WorkspaceTab,
  WorkspaceUser,
} from './types/hydro';

const WORKBENCH_TABS: { id: WorkspaceTab; label: string; icon: typeof Compass }[] = [
  { id: 'radar', label: 'AR Water Radar', icon: Compass },
  { id: 'lab', label: 'Field Vision Lab', icon: ScanEye },
  { id: 'simulator', label: 'Treatment Sim', icon: FlaskConical },
  { id: 'map', label: 'Watershed Map', icon: MapPin },
];

function HydroTraceWorkspace() {
  const [demoState, setDemoState] = useState<DemoState>(() => loadDemoState());
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(demoState.activeTab);
  const [user, setUser] = useState<WorkspaceUser | null>(demoState.enabled ? DEMO_USER : null);
  const [authLoading, setAuthLoading] = useState<boolean>(!demoState.enabled);
  const [authError, setAuthError] = useState<string | null>(null);

  // Shared Geospatial & NASA Hydrology State
  const [activeLat, setActiveLat] = useState<number>(demoState.location.lat);
  const [activeLng, setActiveLng] = useState<number>(demoState.location.lng);
  const [activeLocationLabel, setActiveLocationLabel] = useState<string>(demoState.location.label);
  const [radarData, setRadarData] = useState<NasaWaterRadarData | null>(null);
  const [radarLoading, setRadarLoading] = useState<boolean>(true);
  const [radarError, setRadarError] = useState<string | null>(null);

  // Cross-module handoffs: AR -> Lab -> Map
  const [capturedImageDataUrl, setCapturedImageDataUrl] = useState<string | null>(null);
  const [capturedNasaSummary, setCapturedNasaSummary] = useState<string | null>(null);
  const [draftFromLab, setDraftFromLab] = useState<DraftReportFromLab | null>(null);

  useEffect(() => {
    saveDemoState(demoState);
  }, [demoState]);

  const selectTab = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    setDemoState((prev) => (prev.activeTab === tab ? prev : { ...prev, activeTab: tab }));
  }, []);

  const handleToggleDemoMode = useCallback(() => {
    setDemoState((prev) => ({ ...prev, enabled: !prev.enabled }));
    setAuthError(null);
  }, []);

  useEffect(() => {
    if (demoState.enabled) {
      setUser(DEMO_USER);
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    connectLiveFirebase();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);

      if (nextUser) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: (
                nextUser.displayName ||
                nextUser.email?.split('@')[0] ||
                'Citizen Steward'
              ).slice(0, 80),
              reportsSubmitted: 0,
              verificationsLogged: 0,
              joinedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${nextUser.uid}`);
        }
      }
    });
    return () => unsub();
  }, [demoState.enabled]);

  const fetchNasaRadar = useCallback(async (lat: number, lng: number, forceRefresh = false) => {
    setRadarLoading(true);
    setRadarError(null);
    if (demoState.enabled) {
      setRadarData(buildDemoRadarData(lat, lng));
      setRadarLoading(false);
      return;
    }
    try {
      const refreshParam = forceRefresh ? '&refresh=1' : '';
      const response = await fetch(
        `/api/nasa/water-radar?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}${refreshParam}`
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to load NASA hydrology grid.');
      }
      setRadarData(data as NasaWaterRadarData);
    } catch (err) {
      setRadarError(
        err instanceof Error ? err.message : 'Unable to reach NASA POWER hydrology service.'
      );
    } finally {
      setRadarLoading(false);
    }
  }, [demoState.enabled]);

  useEffect(() => {
    void fetchNasaRadar(activeLat, activeLng);
  }, [activeLat, activeLng, fetchNasaRadar]);

  const handleChangeCoordinates = useCallback((lat: number, lng: number, label: string) => {
    setActiveLat(lat);
    setActiveLng(lng);
    setActiveLocationLabel(label);
    setDemoState((prev) => ({ ...prev, location: { lat, lng, label } }));
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    if (demoState.enabled) return;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    if (demoState.enabled) return;
    try {
      await signOut(auth);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed.');
    }
  };

  const handleDemoSubmitReport = useCallback((report: WaterReportRecord) => {
    setDemoState((prev) => ({ ...prev, reports: [report, ...prev.reports].slice(0, 60) }));
  }, []);

  const handleDemoVerifyReport = useCallback((reportId: string, verifierUid: string) => {
    setDemoState((prev) => {
      const existing = prev.verifications[reportId] || [];
      if (existing.includes(verifierUid)) return prev;
      const next = [...existing, verifierUid];
      return {
        ...prev,
        verifications: { ...prev.verifications, [reportId]: next },
        reports: prev.reports.map((report) =>
          report.id === reportId
            ? {
                ...report,
                verificationCount: next.length,
                status: report.status === 'mitigated' ? 'mitigated' : 'verified',
              }
            : report
        ),
      };
    });
  }, []);

  const handleDemoMitigateReport = useCallback((reportId: string) => {
    setDemoState((prev) => ({
      ...prev,
      reports: prev.reports.map((report) =>
        report.id === reportId ? { ...report, status: 'mitigated' } : report
      ),
    }));
  }, []);

  const handleCaptureToLab = (dataUrl: string, nasaSummary: string, locLabel: string) => {
    setCapturedImageDataUrl(dataUrl);
    setCapturedNasaSummary(nasaSummary);
    setActiveLocationLabel(locLabel);
    selectTab('lab');
  };

  const handlePublishToMap = (draft: DraftReportFromLab) => {
    setDraftFromLab(draft);
    selectTab('map');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#e7ebe8] text-[#10291a]">
      <ScrollStoryLanding
        activeLat={activeLat}
        activeLng={activeLng}
        activeLocationLabel={activeLocationLabel}
        radarData={radarData}
        onSelectWorkspace={selectTab}
      >
        {/* Interactive Field Workbench Container */}
        <div className="bg-[#f6f7f4] border border-[#10291a]/12 rounded-2xl p-4 sm:p-6 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#10291a]/10">
            <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="Field tools">
              {WORKBENCH_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => selectTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#10291a] text-[#c6f35c]'
                        : 'bg-white text-[#2c4434] border border-[#10291a]/12 hover:bg-[#e7ebe8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={handleToggleDemoMode}
                aria-pressed={demoState.enabled}
                title={
                  demoState.enabled
                    ? 'Demo mode uses synthetic data stored in this browser tab. Switch off to use live services.'
                    : 'Live mode uses NASA, Firebase, and AI services. Switch on for local demo data.'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  demoState.enabled
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-white text-[#2c4434] border-[#10291a]/15 hover:bg-[#e7ebe8]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Demo {demoState.enabled ? 'ON' : 'OFF'}</span>
              </button>

              {demoState.enabled ? (
                <span className="text-xs text-[#475569]">
                  Demo Steward · local session data
                </span>
              ) : authLoading ? (
                <span className="ht-mono text-[#2c4434]">Checking account…</span>
              ) : user ? (
                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-[#10291a] truncate max-w-[160px]">
                    {user.displayName || user.email?.split('@')[0] || 'Steward'}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#10291a]/15 text-[#10291a] rounded-lg hover:bg-[#e7ebe8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-[#c6f35c] text-[#10291a] rounded-lg hover:bg-[#a9dd3a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign in to log reports</span>
                </button>
              )}
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="underline font-medium cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          <Suspense
            fallback={
              <div className="p-8 text-sm text-[#2c4434]" role="status">
                Loading workspace...
              </div>
            }
          >
            {activeTab === 'radar' && (
              <ArWaterRadar
                activeLat={activeLat}
                activeLng={activeLng}
                activeLocationLabel={activeLocationLabel}
                radarData={radarData}
                radarLoading={radarLoading}
                radarError={radarError}
                onChangeCoordinates={handleChangeCoordinates}
                onRetryFetch={(force?: boolean) => void fetchNasaRadar(activeLat, activeLng, Boolean(force))}
                onCaptureToLab={handleCaptureToLab}
                demoMode={demoState.enabled}
              />
            )}

            {activeTab === 'lab' && (
              <FieldVisionLab
                capturedImageDataUrl={capturedImageDataUrl}
                capturedNasaSummary={capturedNasaSummary}
                activeLat={activeLat}
                activeLng={activeLng}
                activeLocationLabel={activeLocationLabel}
                onPublishToMap={handlePublishToMap}
                demoMode={demoState.enabled}
              />
            )}

            {activeTab === 'simulator' && <TreatmentSimulator />}

            {activeTab === 'map' && (
              <WatershedMap
                user={user}
                activeLat={activeLat}
                activeLng={activeLng}
                activeLocationLabel={activeLocationLabel}
                draftFromLab={draftFromLab}
                onClearDraft={() => setDraftFromLab(null)}
                onRequireSignIn={handleSignIn}
                demoMode={demoState.enabled}
                demoReports={demoState.reports}
                demoVerifications={demoState.verifications}
                onDemoReportSubmit={handleDemoSubmitReport}
                onDemoReportVerify={handleDemoVerifyReport}
                onDemoReportMitigate={handleDemoMitigateReport}
              />
            )}
          </Suspense>
        </div>
      </ScrollStoryLanding>

      <footer className="bg-white border-t border-[#10291a]/10">
        <div className="max-w-[1380px] mx-auto px-6 sm:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#2c4434]">
          <span>
            HydroTrace · UN SDG 6 Clean Water &amp; Sanitation Field Platform · Acodemic ×
            KeebsforWater Global SDG Hackathon
          </span>
          <span>
            Hydrology data via NASA POWER (MERRA-2) · Mapping via OpenStreetMap &amp; Leaflet
          </span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HydroTraceWorkspace />
    </ErrorBoundary>
  );
}
