import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Filter,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';

interface TreatmentStages {
  coagulation: boolean;
  biosand: boolean;
  activatedCarbon: boolean;
  uvDisinfection: boolean;
  chlorination: boolean;
}

interface SourcePreset {
  id: string;
  label: string;
  turbidityNTU: number;
  phLevel: number;
  pathogenCFU: number;
  nitrateMgL: number;
  demandLDay: number;
}

const SOURCE_PRESETS: SourcePreset[] = [
  {
    id: 'flood-well',
    label: 'Flood-Affected Well',
    turbidityNTU: 68,
    phLevel: 6.7,
    pathogenCFU: 1850,
    nitrateMgL: 18,
    demandLDay: 120,
  },
  {
    id: 'agri-runoff',
    label: 'Agricultural Runoff Canal',
    turbidityNTU: 32,
    phLevel: 7.4,
    pathogenCFU: 920,
    nitrateMgL: 64,
    demandLDay: 180,
  },
  {
    id: 'urban-sediment',
    label: 'Corroded Urban Main',
    turbidityNTU: 14,
    phLevel: 8.1,
    pathogenCFU: 140,
    nitrateMgL: 11,
    demandLDay: 240,
  },
];

export const TreatmentSimulator: React.FC = () => {
  const [turbidityNTU, setTurbidityNTU] = useState<number>(68);
  const [phLevel, setPhLevel] = useState<number>(6.7);
  const [pathogenCFU, setPathogenCFU] = useState<number>(1850);
  const [nitrateMgL, setNitrateMgL] = useState<number>(18);
  const [demandLDay, setDemandLDay] = useState<number>(120);

  const [stages, setStages] = useState<TreatmentStages>({
    coagulation: true,
    biosand: true,
    activatedCarbon: false,
    uvDisinfection: true,
    chlorination: false,
  });

  const applyPreset = (preset: SourcePreset) => {
    setTurbidityNTU(preset.turbidityNTU);
    setPhLevel(preset.phLevel);
    setPathogenCFU(preset.pathogenCFU);
    setNitrateMgL(preset.nitrateMgL);
    setDemandLDay(preset.demandLDay);
  };

  const toggleStage = (key: keyof TreatmentStages) => {
    setStages((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const simulation = useMemo(() => {
    let curTurbidity = turbidityNTU;
    let curPathogens = pathogenCFU;
    let curNitrate = nitrateMgL;
    let curPh = phLevel;
    const warnings: string[] = [];

    // Stage 1: Alum Coagulation & Settling
    if (stages.coagulation) {
      curTurbidity *= 0.22;
      curPathogens *= 0.4;
      curPh = Math.max(5.5, curPh - 0.2);
    }

    // Stage 2: Biosand Filtration
    if (stages.biosand) {
      curTurbidity *= 0.14;
      curPathogens *= 0.08;
    }

    // Stage 3: Granular Activated Carbon
    if (stages.activatedCarbon) {
      curTurbidity *= 0.72;
      curNitrate *= 0.68;
      curPathogens *= 0.85;
    }

    const turbidityBeforeDisinfection = curTurbidity;

    // Stage 4: Solar UV / UV-C Disinfection (requires low turbidity < 5 NTU)
    if (stages.uvDisinfection) {
      if (turbidityBeforeDisinfection > 5) {
        curPathogens *= 0.55;
        warnings.push(
          `Suspended solids (${turbidityBeforeDisinfection.toFixed(1)} NTU) shield pathogens from UV rays. Enable Coagulation or Biosand pre-filtration to reach < 5 NTU.`
        );
      } else {
        curPathogens *= 0.001;
      }
    }

    // Stage 5: Free Chlorine Dosing
    if (stages.chlorination) {
      if (turbidityBeforeDisinfection > 10) {
        curPathogens *= 0.12;
        warnings.push(
          'High turbidity consumes free chlorine rapidly before full microbial inactivation.'
        );
      } else if (curPh > 8.0) {
        curPathogens *= 0.02;
        warnings.push(
          `Elevated pH (${curPh.toFixed(1)}) reduces hypochlorous acid fraction; extend chlorine contact time to 45 min.`
        );
      } else {
        curPathogens *= 0.0005;
      }
    }

    const finalTurbidity = Number(curTurbidity.toFixed(2));
    const finalPathogens = Math.round(curPathogens);
    const finalNitrate = Number(curNitrate.toFixed(1));
    const finalPh = Number(curPh.toFixed(1));

    if (finalNitrate > 50) {
      warnings.push(
        `Dissolved nitrate (${finalNitrate} mg/L) exceeds the 50 mg/L WHO limit. Standard filtration and disinfection cannot remove dissolved nitrate; add reverse osmosis or blend with low-nitrate water.`
      );
    }

    const passTurbidity = finalTurbidity <= 1.0;
    const passPathogens = finalPathogens === 0;
    const passNitrate = finalNitrate <= 50;
    const passPh = finalPh >= 6.5 && finalPh <= 8.5;
    const isPotable = passTurbidity && passPathogens && passNitrate && passPh;

    const activeCount = Object.values(stages).filter(Boolean).length;
    const estimatedCostUsdPer1000L =
      (stages.coagulation ? 0.18 : 0) +
      (stages.biosand ? 0.05 : 0) +
      (stages.activatedCarbon ? 0.45 : 0) +
      (stages.uvDisinfection ? 0.12 : 0) +
      (stages.chlorination ? 0.04 : 0);

    return {
      finalTurbidity,
      finalPathogens,
      finalNitrate,
      finalPh,
      passTurbidity,
      passPathogens,
      passNitrate,
      passPh,
      isPotable,
      warnings,
      activeCount,
      estimatedCostUsdPer1000L: Number(estimatedCostUsdPer1000L.toFixed(2)),
    };
  }, [turbidityNTU, phLevel, pathogenCFU, nitrateMgL, stages]);

  const stageItems: {
    key: keyof TreatmentStages;
    step: string;
    title: string;
    role: string;
  }[] = [
    {
      key: 'coagulation',
      step: '01',
      title: 'Alum Coagulation',
      role: 'Aggregates suspended clay & colloids',
    },
    {
      key: 'biosand',
      step: '02',
      title: 'Biosand Filtration',
      role: 'Removes turbidity & 92% microbes',
    },
    {
      key: 'activatedCarbon',
      step: '03',
      title: 'Activated Carbon',
      role: 'Adsorbs organics & trims nitrates',
    },
    {
      key: 'uvDisinfection',
      step: '04',
      title: 'UV / SODIS',
      role: 'Inactivates DNA if < 5 NTU clear',
    },
    {
      key: 'chlorination',
      step: '05',
      title: 'Free Chlorine',
      role: 'Residual barrier against regrowth',
    },
  ];

  return (
    <section className="space-y-6">
      <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[#475569]">
            UN SDG 6.1 · Interactive Hydrological Engineering Bench
          </p>
          <h1 className="text-2xl sm:text-3xl font-serif font-semibold text-[#0F172A] mt-1">
            WHO Potable Water Treatment Simulator
          </h1>
          <p className="text-sm text-[#475569] mt-1.5 max-w-2xl leading-relaxed">
            Configure raw source contamination and toggle physical or chemical treatment barriers
            to test how multi-stage engineering achieves WHO drinking-water safety.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {SOURCE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="px-3 py-1.5 text-xs font-medium bg-[#EEF2F6] text-[#0F172A] rounded-md hover:bg-[#DCE4EE] transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => applyPreset(SOURCE_PRESETS[0])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#D8E0E8] text-[#475569] rounded-md hover:text-[#0F172A] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Calibration Rail */}
        <div className="lg:col-span-4 bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
            <Sliders className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0F172A]">Raw Source Water Parameters</h2>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-turbidity" className="font-medium text-[#0F172A]">
                  Turbidity (Suspended Solids)
                </label>
                <span className="font-mono tabular-nums text-[#0369A1] font-semibold">
                  {turbidityNTU} NTU
                </span>
              </div>
              <input
                id="sim-turbidity"
                type="range"
                min={1}
                max={150}
                value={turbidityNTU}
                onChange={(e) => setTurbidityNTU(Number(e.target.value))}
                className="w-full accent-[#0369A1] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-pathogens" className="font-medium text-[#0F172A]">
                  Microbial Load (E. coli)
                </label>
                <span className="font-mono tabular-nums text-[#0369A1] font-semibold">
                  {pathogenCFU} CFU/100mL
                </span>
              </div>
              <input
                id="sim-pathogens"
                type="range"
                min={0}
                max={5000}
                step={20}
                value={pathogenCFU}
                onChange={(e) => setPathogenCFU(Number(e.target.value))}
                className="w-full accent-[#0369A1] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-nitrate" className="font-medium text-[#0F172A]">
                  Dissolved Nitrates (NO₃⁻)
                </label>
                <span className="font-mono tabular-nums text-[#0369A1] font-semibold">
                  {nitrateMgL} mg/L
                </span>
              </div>
              <input
                id="sim-nitrate"
                type="range"
                min={0}
                max={120}
                value={nitrateMgL}
                onChange={(e) => setNitrateMgL(Number(e.target.value))}
                className="w-full accent-[#0369A1] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-ph" className="font-medium text-[#0F172A]">
                  Source pH Level
                </label>
                <span className="font-mono tabular-nums text-[#0369A1] font-semibold">
                  pH {phLevel.toFixed(1)}
                </span>
              </div>
              <input
                id="sim-ph"
                type="range"
                min={4.5}
                max={9.5}
                step={0.1}
                value={phLevel}
                onChange={(e) => setPhLevel(Number(e.target.value))}
                className="w-full accent-[#0369A1] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-demand" className="font-medium text-[#0F172A]">
                  Community Daily Target
                </label>
                <span className="font-mono tabular-nums text-[#0F172A] font-semibold">
                  {demandLDay} L/day
                </span>
              </div>
              <input
                id="sim-demand"
                type="range"
                min={20}
                max={400}
                step={10}
                value={demandLDay}
                onChange={(e) => setDemandLDay(Number(e.target.value))}
                className="w-full accent-[#0F172A] cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Right Interactive Treatment Train & WHO Compliance Table */}
        <div className="lg:col-span-8 space-y-6">
          {/* Interactive 5-Stage Pipeline */}
          <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-[#0369A1]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Interactive Multi-Barrier Treatment Train
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-[#475569]">
                {simulation.activeCount} / 5 stages engaged · ~${simulation.estimatedCostUsdPer1000L.toFixed(2)} per 1,000 L
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              {stageItems.map((item) => {
                const active = stages[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleStage(item.key)}
                    className={`text-left p-3.5 rounded-lg border transition-colors duration-150 cursor-pointer flex flex-col justify-between min-h-[116px] ${
                      active
                        ? 'bg-sky-50/70 border-[#0369A1] text-[#0F172A]'
                        : 'bg-[#F7F9FB] border-[#E2E8F0] text-[#475569] hover:bg-[#EEF2F6]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span>{item.step}</span>
                      <span className={active ? 'text-[#0369A1] font-semibold' : 'text-[#94A3B8]'}>
                        {active ? 'ON' : 'BYPASS'}
                      </span>
                    </div>
                    <div className="mt-2">
                      <div className="text-xs font-semibold text-[#0F172A]">{item.title}</div>
                      <p className="text-[11px] text-[#475569] mt-1 leading-snug">{item.role}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Process Physics Warnings */}
            {simulation.warnings.length > 0 && (
              <div className="space-y-2 pt-2">
                {simulation.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Effluent Quality & WHO Compliance Readout */}
          <div className="bg-white border border-[#D8E0E8] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap pb-3 border-b border-[#E2E8F0]">
              <div>
                <p className="text-xs font-mono text-[#475569]">TREATED EFFLUENT VERIFICATION</p>
                <h2 className="text-xl font-serif font-semibold text-[#0F172A] mt-0.5">
                  {simulation.isPotable
                    ? 'Potable Water Standard Achieved'
                    : 'Additional Barrier Required Before Consumption'}
                </h2>
              </div>

              <div
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border ${
                  simulation.isPotable
                    ? 'bg-teal-50 border-teal-200 text-teal-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {simulation.isPotable ? (
                  <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                ) : (
                  <Droplets className="w-4 h-4 text-amber-700" />
                )}
                <span>
                  {simulation.isPotable
                    ? `WHO Safe · ${demandLDay} L/day`
                    : 'Fails WHO Limit'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[11px] font-mono text-[#475569]">
                    <th className="py-2 pr-4 font-medium">PARAMETER</th>
                    <th className="py-2 px-4 font-medium">RAW SOURCE</th>
                    <th className="py-2 px-4 font-medium">TREATED OUTPUT</th>
                    <th className="py-2 px-4 font-medium">WHO GUIDELINE</th>
                    <th className="py-2 pl-4 font-medium text-right">STATUS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  <tr>
                    <td className="py-3 pr-4 font-medium text-[#0F172A]">Turbidity</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">
                      {turbidityNTU} NTU
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0F172A]">
                      {simulation.finalTurbidity} NTU
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">&le; 1.0 NTU</td>
                    <td className="py-3 pl-4 text-right font-mono text-xs">
                      {simulation.passTurbidity ? (
                        <span className="inline-flex items-center gap-1 text-[#0F766E]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                        </span>
                      ) : (
                        <span className="text-amber-800">Exceeds</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium text-[#0F172A]">E. coli / Pathogens</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">
                      {pathogenCFU} CFU
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0F172A]">
                      {simulation.finalPathogens} CFU
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">0 CFU/100mL</td>
                    <td className="py-3 pl-4 text-right font-mono text-xs">
                      {simulation.passPathogens ? (
                        <span className="inline-flex items-center gap-1 text-[#0F766E]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                        </span>
                      ) : (
                        <span className="text-rose-700">Unsafe</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium text-[#0F172A]">Nitrate (NO₃⁻)</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">
                      {nitrateMgL} mg/L
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0F172A]">
                      {simulation.finalNitrate} mg/L
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">&le; 50 mg/L</td>
                    <td className="py-3 pl-4 text-right font-mono text-xs">
                      {simulation.passNitrate ? (
                        <span className="inline-flex items-center gap-1 text-[#0F766E]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                        </span>
                      ) : (
                        <span className="text-rose-700">Exceeds</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-medium text-[#0F172A]">pH Balance</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">
                      {phLevel.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-[#0F172A]">
                      {simulation.finalPh.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#475569]">6.5 – 8.5</td>
                    <td className="py-3 pl-4 text-right font-mono text-xs">
                      {simulation.passPh ? (
                        <span className="inline-flex items-center gap-1 text-[#0F766E]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                        </span>
                      ) : (
                        <span className="text-amber-800">Out of range</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
