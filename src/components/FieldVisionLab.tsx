import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  MapPinPlus,
  Microscope,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { buildDemoDiagnostic } from '../data/demoMode';
import type { DiagnosticResult, DraftReportFromLab } from '../types/hydro';

interface FieldVisionLabProps {
  capturedImageDataUrl: string | null;
  capturedNasaSummary: string | null;
  activeLat: number;
  activeLng: number;
  activeLocationLabel: string;
  onPublishToMap: (draft: DraftReportFromLab) => void;
  demoMode: boolean;
}

function getSeverityMeta(severity: DiagnosticResult['severity']) {
  if (severity === 'critical') {
    return {
      label: 'Critical Advisory',
      classes: 'text-rose-800 bg-rose-50 border-rose-200',
      Icon: ShieldAlert,
    };
  }
  if (severity === 'advisory') {
    return {
      label: 'Treatment Advisory',
      classes: 'text-amber-900 bg-amber-50 border-amber-200',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'Within Safe Range',
    classes: 'text-teal-900 bg-teal-50 border-teal-200',
    Icon: CheckCircle2,
  };
}

function getMimeFromDataUrl(dataUrl: string, fallback = 'image/jpeg'): string {
  const match = dataUrl.match(/^data:([^;]+);/);
  return match?.[1] || fallback;
}

export const FieldVisionLab: React.FC<FieldVisionLabProps> = ({
  capturedImageDataUrl,
  capturedNasaSummary,
  activeLat,
  activeLng,
  activeLocationLabel,
  onPublishToMap,
  demoMode,
}) => {
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(capturedImageDataUrl);
  const [imageLabel, setImageLabel] = useState<string | null>(
    capturedImageDataUrl ? `Live AR capture from ${activeLocationLabel}` : null
  );
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [result, setResult] = useState<DiagnosticResult | null>(null);

  const requestCounterRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastAutoCapturedRef = useRef<string | null>(null);

  const analyzeImage = useCallback(
    async (
      dataUrl: string,
      explicitMimeType?: string,
      sourceHint = 'auto_detect',
      labelHint = ''
    ) => {
      const requestId = ++requestCounterRef.current;
      setAnalyzing(true);
      setAnalysisError(null);
      setResult(null);

      try {
        const mimeType = explicitMimeType || getMimeFromDataUrl(dataUrl);
        const nasaContext =
          capturedNasaSummary || `Coordinates ${activeLat.toFixed(3)}, ${activeLng.toFixed(3)}`;

        if (demoMode) {
          const demoResult = buildDemoDiagnostic({
            sourceType: sourceHint,
            label: labelHint,
            nasaContext,
          });
          if (requestId === requestCounterRef.current) setResult(demoResult);
          return;
        }

        const response = await fetch('/api/diagnostics/analyze-sample', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType,
            sourceType: sourceHint,
            notes: '',
            nasaContext,
          }),
        });
        const data = await response.json();
        if (requestId !== requestCounterRef.current) return;

        if (!response.ok) {
          throw new Error(data.error || 'Diagnostic request failed.');
        }
        setResult(data as DiagnosticResult);
      } catch (err) {
        if (requestId !== requestCounterRef.current) return;
        setAnalysisError(
          err instanceof Error ? err.message : 'Unable to analyze uploaded image.'
        );
      } finally {
        if (requestId === requestCounterRef.current) {
          setAnalyzing(false);
        }
      }
    },
    [activeLat, activeLng, capturedNasaSummary, demoMode]
  );

  // Auto-analyze when an AR frame is forwarded from AR Water Radar
  useEffect(() => {
    if (capturedImageDataUrl && capturedImageDataUrl !== lastAutoCapturedRef.current) {
      lastAutoCapturedRef.current = capturedImageDataUrl;
      setSelectedPreviewUrl(capturedImageDataUrl);
      setImageLabel(`Live AR capture from ${activeLocationLabel}`);
      void analyzeImage(
        capturedImageDataUrl,
        undefined,
        'ar_camera_capture',
        `Live AR capture ${activeLocationLabel}`
      );
    }
  }, [capturedImageDataUrl, activeLocationLabel, analyzeImage]);

  const processSelectedFile = useCallback(
    (file: File | undefined | null) => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        setAnalysisError('Please upload an image file (JPEG, PNG, or WebP).');
        return;
      }
      if (file.size > 6 * 1024 * 1024) {
        setAnalysisError('Image must be under 6 MB.');
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl) return;
        setSelectedPreviewUrl(dataUrl);
        setImageLabel(file.name);
        void analyzeImage(dataUrl, file.type, 'auto_detect', file.name);
      };
      reader.onerror = () => {
        setAnalysisError('Could not read the selected image file.');
      };
      reader.readAsDataURL(file);
    },
    [analyzeImage]
  );

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    processSelectedFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    processSelectedFile(e.dataTransfer.files?.[0]);
  };

  const handlePromoteToMap = () => {
    if (!result) return;
    onPublishToMap({
      title: result.sampleTitle,
      category: result.category,
      severity: result.severity,
      description: `${result.primaryFinding} ${result.remediationSteps[0] || ''}`.trim(),
      estimatedMetricLabel: result.estimatedMetricLabel,
      nasaWetnessContext:
        capturedNasaSummary || `Location ${activeLat.toFixed(2)}, ${activeLng.toFixed(2)}`,
      latitude: activeLat,
      longitude: activeLng,
      locationLabel: activeLocationLabel,
    });
  };

  const sevMeta = result ? getSeverityMeta(result.severity) : null;

  return (
    <section className="space-y-6">
      <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 sm:p-6">
        <p className="text-xs font-mono text-[#475569]">
          UN SDG 6.1 &amp; 6.3 · Instant Photo Water Diagnostic
        </p>
        <h1 className="text-2xl sm:text-3xl font-serif font-semibold text-[#0F172A] mt-1">
          Field Vision Lab
        </h1>
        <p className="text-sm text-[#475569] mt-1.5 max-w-3xl leading-relaxed">
          Upload or drop any water sample, test strip, pond, or pipe leak photo. Analysis starts
          automatically and tells you what it sees, safety risk, and recommended next steps.
        </p>
        {demoMode && (
          <p className="text-xs text-[#0F766E] mt-2">
            Demo mode: diagnostics are generated locally from sample heuristics; images stay in this
            tab.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Single-Step Image Upload & Preview */}
        <div className="lg:col-span-6 bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs font-mono text-[#475569]">UPLOAD PHOTO TO ANALYZE</span>
            <div className="flex items-center gap-2">
              {selectedPreviewUrl && (
                <button
                  type="button"
                  onClick={() => void analyzeImage(selectedPreviewUrl)}
                  disabled={analyzing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F7F9FB] border border-[#D8E0E8] rounded-lg hover:bg-[#EEF2F6] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                  <span>Re-analyze</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0369A1] rounded-lg hover:bg-[#075985] transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{selectedPreviewUrl ? 'Change Image' : 'Upload Image'}</span>
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileInputChange}
            className="sr-only"
            aria-label="Upload water or leak photo for instant analysis"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => {
              if (!selectedPreviewUrl) fileInputRef.current?.click();
            }}
            className={`relative aspect-[4/3] w-full rounded-xl overflow-hidden border-2 border-dashed transition-colors flex items-center justify-center ${
              isDragging
                ? 'border-[#0369A1] bg-sky-50/80'
                : selectedPreviewUrl
                  ? 'border-[#D8E0E8] bg-[#EEF2F6]'
                  : 'border-[#CBD5E1] bg-[#F7F9FB] hover:border-[#0369A1] hover:bg-sky-50/40 cursor-pointer'
            }`}
          >
            {selectedPreviewUrl ? (
              <>
                <img
                  src={selectedPreviewUrl}
                  alt={imageLabel || 'Uploaded field specimen'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {analyzing && (
                  <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs flex flex-col items-center justify-center gap-2.5 text-white px-4 text-center">
                    <Loader2 className="w-7 h-7 animate-spin text-sky-300" />
                    <span className="text-sm font-medium">Analyzing uploaded image…</span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center text-center px-6 py-8 space-y-3">
                <div className="w-12 h-12 rounded-full bg-white border border-[#D8E0E8] flex items-center justify-center text-[#0369A1]">
                  <ImagePlus className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    Drop an image here or click to upload
                  </p>
                  <p className="text-xs text-[#475569] max-w-xs">
                    Supports water jars, rivers, test strips, or leaking pipes (JPEG, PNG, WebP up
                    to 6 MB).
                  </p>
                </div>
              </div>
            )}
          </div>

          {imageLabel && (
            <p className="text-xs font-mono text-[#475569] truncate">File: {imageLabel}</p>
          )}
        </div>

        {/* Right Diagnostic Output Plate */}
        <div className="lg:col-span-6 bg-white border border-[#D8E0E8] rounded-xl p-5 sm:p-6 min-h-[440px] flex flex-col">
          {analysisError && (
            <div className="mb-4 p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-900">
              {analysisError}
            </div>
          )}

          {analyzing && (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3 py-16">
              <Loader2 className="w-7 h-7 animate-spin text-[#0369A1]" />
              <p className="text-sm font-medium text-[#0F172A]">
                Identifying what is in your photo &amp; checking water quality…
              </p>
              <p className="text-xs text-[#475569]">
                Evaluating visual signals against WHO Drinking-Water Guidelines
              </p>
            </div>
          )}

          {!analyzing && !result && (
            <div className="flex-1 flex flex-col items-center justify-center text-center space-y-3 py-16">
              <Microscope className="w-8 h-8 text-[#94A3B8]" aria-hidden="true" />
              <h2 className="text-xl font-serif font-medium text-[#0F172A]">
                Upload an Image to Diagnose
              </h2>
              <p className="text-sm text-[#475569] max-w-sm leading-relaxed">
                As soon as you upload a photo, Field Vision Lab automatically inspects it and tells
                you what is detected, safety status, and what action to take.
              </p>
            </div>
          )}

          {!analyzing && result && sevMeta && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-[#475569]">
                    <span>{result.sdgTarget}</span>
                    <span aria-hidden="true">·</span>
                    <span>{result.category.replace('_', ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{result.confidencePct}% confidence</span>
                  </div>
                  <h2 className="text-2xl font-serif font-semibold text-[#0F172A] mt-1">
                    {result.sampleTitle}
                  </h2>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg shrink-0 ${sevMeta.classes}`}
                >
                  <sevMeta.Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{sevMeta.label}</span>
                </div>
              </div>

              {/* Key Quantitative Estimate */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg p-3.5">
                  <span className="block text-[11px] font-mono text-[#475569]">
                    ESTIMATED DIAGNOSTIC METRIC
                  </span>
                  <span className="text-lg font-mono font-semibold tabular-nums text-[#0F172A] mt-0.5 block">
                    {result.estimatedMetricLabel}
                  </span>
                </div>
                <div className="bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg p-3.5">
                  <span className="block text-[11px] font-mono text-[#475569]">
                    WHO / BENCHMARK COMPARISON
                  </span>
                  <span className="text-xs text-[#0F172A] mt-1 block leading-relaxed">
                    {result.whoStandardComparison}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#475569]">
                  What This Image Shows
                </h3>
                <p className="text-sm text-[#0F172A] leading-relaxed">{result.primaryFinding}</p>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#475569]">
                  Observed Visual Signals
                </h3>
                <ul className="space-y-1.5 text-sm text-[#334155]">
                  {result.visualSignals.map((sig, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-mono text-xs text-[#0369A1] mt-0.5">
                        0{i + 1}.
                      </span>
                      <span>{sig}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#475569]">
                  Recommended Actions
                </h3>
                <ol className="space-y-2 text-sm text-[#0F172A]">
                  {result.remediationSteps.map((step, i) => (
                    <li
                      key={i}
                      className="p-2.5 bg-[#F7F9FB] border border-[#E2E8F0] rounded-lg flex items-start gap-2.5"
                    >
                      <span className="font-mono text-xs font-semibold text-[#0F766E] mt-0.5">
                        Step {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xs font-mono text-[#475569]">
                  Ready to log at {activeLocationLabel}
                </span>
                <button
                  type="button"
                  onClick={handlePromoteToMap}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#115E59] transition-colors cursor-pointer"
                >
                  <MapPinPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Publish to Watershed Map</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
