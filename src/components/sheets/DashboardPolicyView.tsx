import React, { useMemo, useState } from 'react';
import {
  MatrixMode,
  RiskAppData,
  RiskPolicyConfig,
  SheetId,
} from '../../types/risk';
import {
  clampScale,
  computeRiskScore,
  DASAR_HUKUM,
  getMaxScale,
  getRiskLevel,
  SCALE_LABELS_4X4,
  SCALE_LABELS_5X5,
} from '../../utils/riskLogic';
import { RiskBadge } from '../ui/RiskBadge';
import { ArrowRight, CheckCircle2, Info, Scale } from 'lucide-react';

interface DashboardPolicyViewProps {
  data: RiskAppData;
  onUpdatePolicy: (patch: Partial<RiskPolicyConfig>) => void;
  onNavigate: (sheet: SheetId) => void;
}

type HeatmapFilter = 'all' | 'strategis' | 'operasional';

interface MappedRiskItem {
  id: string;
  level: 'Strategis' | 'Operasional';
  code: string;
  uraian: string;
  pemilik: string;
  dampak: number;
  kemungkinan: number;
  skor: number;
  isPriority: boolean;
  targetSheet: SheetId;
}

export const DashboardPolicyView: React.FC<DashboardPolicyViewProps> = ({
  data,
  onUpdatePolicy,
  onNavigate,
}) => {
  const { policy } = data;
  const mode = policy.matrixMode;
  const maxScale = getMaxScale(mode);
  const [heatmapScope, setHeatmapScope] = useState<HeatmapFilter>('all');
  const [selectedCell, setSelectedCell] = useState<{ k: number; d: number } | null>(null);

  const allMappedRisks = useMemo<MappedRiskItem[]>(() => {
    const strat: MappedRiskItem[] = data.strategicRisks.map((r) => {
      const d = clampScale(r.skala_dampak, mode);
      const k = clampScale(r.skala_kemungkinan, mode);
      const skor = d * k;
      return {
        id: r.id,
        level: 'Strategis',
        code: `${r.kode}.${r.tahun}.${r.no_risiko}`,
        uraian: r.uraian_risiko,
        pemilik: r.pemilik_risiko,
        dampak: d,
        kemungkinan: k,
        skor,
        isPriority: skor >= policy.riskAppetite,
        targetSheet: 'identifikasi-strategis',
      };
    });
    const ops: MappedRiskItem[] = data.operationalRisks.map((r) => {
      const d = clampScale(r.skala_dampak, mode);
      const k = clampScale(r.skala_kemungkinan, mode);
      const skor = d * k;
      return {
        id: r.id,
        level: 'Operasional',
        code: `${r.kode}.${r.tahun}.${r.no_risiko}`,
        uraian: r.uraian_risiko,
        pemilik: r.pemilik_risiko,
        dampak: d,
        kemungkinan: k,
        skor,
        isPriority: skor >= policy.riskAppetite,
        targetSheet: 'identifikasi-operasional',
      };
    });
    return [...strat, ...ops];
  }, [data.strategicRisks, data.operationalRisks, mode, policy.riskAppetite]);

  const filteredForHeatmap = useMemo(() => {
    if (heatmapScope === 'strategis') return allMappedRisks.filter((r) => r.level === 'Strategis');
    if (heatmapScope === 'operasional') return allMappedRisks.filter((r) => r.level === 'Operasional');
    return allMappedRisks;
  }, [allMappedRisks, heatmapScope]);

  const kpis = useMemo(() => {
    const totalStrat = data.strategicRisks.length;
    const totalOps = data.operationalRisks.length;
    const prioStrat = data.strategicRisks.filter(
      (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= policy.riskAppetite
    );
    const prioOps = data.operationalRisks.filter(
      (r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= policy.riskAppetite
    );
    const totalPrio = prioStrat.length + prioOps.length;

    const rtpFilledStrat = prioStrat.filter(
      (r) => Boolean(data.strategicRtp[r.id]?.rencana_tindak_pengendalian?.trim())
    ).length;
    const rtpFilledOps = prioOps.filter(
      (r) => Boolean(data.operationalRtp[r.id]?.rencana_tindak_pengendalian?.trim())
    ).length;
    const totalRtpFilled = rtpFilledStrat + rtpFilledOps;

    const monitoredStrat = prioStrat.filter(
      (r) => Boolean(data.strategicInfokom[r.id]?.realisasi_waktu_pemantauan?.trim())
    ).length;
    const monitoredOps = prioOps.filter(
      (r) => Boolean(data.operationalInfokom[r.id]?.realisasi_waktu_pemantauan?.trim())
    ).length;
    const totalMonitored = monitoredStrat + monitoredOps;

    return {
      totalStrat,
      totalOps,
      prioStratCount: prioStrat.length,
      prioOpsCount: prioOps.length,
      totalPrio,
      totalRtpFilled,
      totalMonitored,
      rtpPct: totalPrio > 0 ? Math.round((totalRtpFilled / totalPrio) * 100) : 100,
    };
  }, [data, mode, policy.riskAppetite]);

  const cellRisksMap = useMemo(() => {
    const map = new Map<string, MappedRiskItem[]>();
    for (const item of filteredForHeatmap) {
      const key = `${item.kemungkinan}-${item.dampak}`;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [filteredForHeatmap]);

  const activeCellRisks = useMemo(() => {
    if (!selectedCell) {
      return filteredForHeatmap
        .filter((r) => r.isPriority)
        .sort((a, b) => b.skor - a.skor);
    }
    return cellRisksMap.get(`${selectedCell.k}-${selectedCell.d}`) ?? [];
  }, [selectedCell, cellRisksMap, filteredForHeatmap]);

  const scaleLegend = mode === '4x4' ? SCALE_LABELS_4X4 : SCALE_LABELS_5X5;

  const handleModeSwitch = (nextMode: MatrixMode) => {
    if (nextMode === mode) return;
    setSelectedCell(null);
    const recommendedAppetite = nextMode === '4x4' ? 9 : 12;
    onUpdatePolicy({
      matrixMode: nextMode,
      riskAppetite:
        (nextMode === '4x4' && policy.riskAppetite > 16) ||
        (nextMode === '5x5' && policy.riskAppetite === 9)
          ? recommendedAppetite
          : policy.riskAppetite,
    });
  };

  const levelCriteria =
    mode === '4x4'
      ? [
          { range: '1 – 2', label: 'Sangat Rendah', note: 'Dapat diterima (pemantauan rutin)', score: 1 },
          { range: '3 – 4', label: 'Rendah', note: 'Dapat diterima (kontrol eksisting)', score: 3 },
          { range: '6 – 9', label: 'Tinggi', note: 'Perlu perhatian; skor ≥ 9 wajib RTP', score: 8 },
          { range: '12 – 16', label: 'Sangat Tinggi', note: 'Risiko Prioritas utama, wajib RTP segera', score: 16 },
        ]
      : [
          { range: '1 – 5', label: 'Sangat Rendah', note: 'Dapat diterima (pemantauan rutin)', score: 2 },
          { range: '6 – 11', label: 'Rendah', note: 'Dapat diterima (kontrol eksisting)', score: 8 },
          { range: '12 – 15', label: 'Moderate', note: 'Pengendalian terukur sesuai ambang batas', score: 12 },
          { range: '16 – 19', label: 'Tinggi', note: 'Wajib Rencana Tindak Pengendalian (RTP)', score: 16 },
          { range: '20 – 25', label: 'Sangat Tinggi', note: 'Prioritas kritis, eskalasi pimpinan OPD', score: 25 },
        ];

  const rowsDesc = Array.from({ length: maxScale }, (_, idx) => maxScale - idx);
  const colsAsc = Array.from({ length: maxScale }, (_, idx) => idx + 1);

  return (
    <div className="space-y-6">
      {/* Identity Banner & Policy Controls */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Kebijakan Risiko</span>
              <span aria-hidden="true">·</span>
              <span>Tahun Penilaian {policy.tahunPenilaian}</span>
              <span aria-hidden="true">·</span>
              <span>Pemerintah Kabupaten Blora</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              {policy.namaOpd}
            </h1>
            <p className="text-sm text-slate-600">
              Ringkasan eksekutif register risiko, konfigurasi skala matriks, serta ambang batas selera risiko (Risk Appetite).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Switch Matriks 4x4 vs 5x5 */}
            <div className="flex items-center gap-1 rounded-full border border-white/80 bg-indigo-50/70 p-1 backdrop-blur-md">
              <button
                type="button"
                onClick={() => handleModeSwitch('4x4')}
                className={`px-4 py-1.5 text-xs transition-all whitespace-nowrap ${
                  mode === '4x4'
                    ? 'btn-glow'
                    : 'rounded-full font-semibold text-slate-600 hover:text-slate-950'
                }`}
              >
                Skala 4×4 (Existing)
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('5x5')}
                className={`px-4 py-1.5 text-xs transition-all whitespace-nowrap ${
                  mode === '5x5'
                    ? 'btn-glow'
                    : 'rounded-full font-semibold text-slate-600 hover:text-slate-950'
                }`}
              >
                Skala 5×5 (BPKP)
              </button>
            </div>

            {/* Risk Appetite Input */}
            <div className="flex items-center gap-2 rounded-xl border border-white/80 bg-white/70 px-3 py-1.5 backdrop-blur-md">
              <label htmlFor="risk-appetite-input" className="text-xs font-medium text-slate-700 whitespace-nowrap">
                Risk Appetite (≥)
              </label>
              <input
                id="risk-appetite-input"
                type="number"
                min={1}
                max={maxScale * maxScale}
                value={policy.riskAppetite}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(maxScale * maxScale, Number(e.target.value) || 1));
                  onUpdatePolicy({ riskAppetite: val });
                }}
                className="w-16 rounded-lg border border-slate-200/90 bg-white/90 px-2 py-1 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Tahun Input */}
            <div className="flex items-center gap-2 rounded-xl border border-white/80 bg-white/70 px-3 py-1.5 backdrop-blur-md">
              <label htmlFor="tahun-penilaian-input" className="text-xs font-medium text-slate-700 whitespace-nowrap">
                Tahun
              </label>
              <input
                id="tahun-penilaian-input"
                type="text"
                maxLength={4}
                value={policy.tahunPenilaian}
                onChange={(e) => onUpdatePolicy({ tahunPenilaian: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })}
                className="w-16 rounded-lg border border-slate-200/90 bg-white/90 px-2 py-1 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('identifikasi-strategis')}
          className="group rounded-lg border border-slate-200 bg-white p-5 text-left transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Risiko Strategis</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900">
            {kpis.totalStrat}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <span>Sheet 1.2</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-medium text-indigo-700">{kpis.prioStratCount} prioritas</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('identifikasi-operasional')}
          className="group rounded-lg border border-slate-200 bg-white p-5 text-left transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Risiko Operasional</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-900">
            {kpis.totalOps}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <span>Sheet 2.2</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-medium text-indigo-700">{kpis.prioOpsCount} prioritas</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('helper-prioritas')}
          className="group rounded-lg border border-slate-200 bg-white p-5 text-left transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Jumlah Risiko Prioritas</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
          </div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-red-700">
            {kpis.totalPrio}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <span className="tabular-nums">Ambang skor ≥ {policy.riskAppetite}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {kpis.prioStratCount} Str / {kpis.prioOpsCount} Ops
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('rtp-strategis')}
          className="group rounded-lg border border-slate-200 bg-white p-5 text-left transition-transform duration-150 hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Status Tindak Lanjut (RTP)</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-emerald-700">
              {kpis.rtpPct}%
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              ({kpis.totalRtpFilled}/{kpis.totalPrio} RTP)
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <span className="tabular-nums">{kpis.totalMonitored} termonitor</span>
            <span aria-hidden="true">·</span>
            <span>Sheet 1.3 / 2.3</span>
          </div>
        </button>
      </div>

      {/* Main Grid: Interactive Risk Matrix Heatmap + Selected Cell Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Heatmap Matrix */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Peta Risiko Interaktif ({mode === '4x4' ? 'Matriks 4×4 Existing' : 'Matriks 5×5 Rekomendasi BPKP'})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Klik sel matriks untuk menelusuri risiko. Garis tegas menandakan zona Risiko Prioritas (skor ≥ {policy.riskAppetite}).
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'strategis', label: 'Strategis' },
                  { id: 'operasional', label: 'Operasional' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHeatmapScope(tab.id)}
                  className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    heatmapScope === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <div className="min-w-[460px]">
              <div className="flex items-stretch gap-3">
                {/* Y-axis label */}
                <div className="flex w-7 shrink-0 items-center justify-center">
                  <span className="-rotate-90 text-xs font-semibold tracking-wide text-slate-500 whitespace-nowrap">
                    Skala Kemungkinan
                  </span>
                </div>

                {/* Matrix grid */}
                <div className="flex-1">
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `96px repeat(${maxScale}, minmax(0, 1fr))`,
                    }}
                  >
                    {rowsDesc.map((k) => {
                      const kMeta = scaleLegend.kemungkinan.find((item) => item.nilai === k);
                      return (
                        <React.Fragment key={k}>
                          <div className="flex flex-col justify-center pr-2 text-right">
                            <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                              {k}
                            </span>
                            <span className="truncate text-[11px] text-slate-500" title={kMeta?.label}>
                              {kMeta?.label}
                            </span>
                          </div>

                          {colsAsc.map((d) => {
                            const score = k * d;
                            const level = getRiskLevel(score, mode);
                            const risksInCell = cellRisksMap.get(`${k}-${d}`) ?? [];
                            const isPriorityCell = score >= policy.riskAppetite;
                            const isSelected = selectedCell?.k === k && selectedCell?.d === d;

                            return (
                              <button
                                key={`${k}-${d}`}
                                type="button"
                                onClick={() =>
                                  setSelectedCell(isSelected ? null : { k, d })
                                }
                                className={`relative flex min-h-[68px] flex-col items-center justify-center rounded-md border p-2 transition-all ${level.cellBg} ${level.cellText} ${
                                  isSelected
                                    ? 'ring-2 ring-[#0F2942] ring-offset-1 border-[#0F2942]'
                                    : isPriorityCell
                                      ? 'border-red-400/80'
                                      : 'border-slate-200/80'
                                }`}
                                title={`Kemungkinan ${k} × Dampak ${d} = ${score} (${level.label}) — ${risksInCell.length} risiko`}
                              >
                                <span className="font-mono text-sm font-bold tabular-nums">
                                  {score}
                                </span>
                                <span className="mt-0.5 text-[10px] font-medium opacity-80">
                                  {level.shortLabel}
                                </span>
                                {risksInCell.length > 0 && (
                                  <span className="mt-1 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white">
                                    {risksInCell.length} risiko
                                  </span>
                                )}
                                {isPriorityCell && (
                                  <span
                                    className="absolute top-1 right-1 text-[9px] font-bold text-red-800/80"
                                    title="Zona Prioritas (≥ Risk Appetite)"
                                  >
                                    P
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}

                    {/* X-axis headers */}
                    <div />
                    {colsAsc.map((d) => {
                      const dMeta = scaleLegend.dampak.find((item) => item.nilai === d);
                      return (
                        <div key={`x-${d}`} className="pt-1.5 text-center">
                          <div className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                            {d}
                          </div>
                          <div className="truncate text-[11px] text-slate-500" title={dMeta?.label}>
                            {dMeta?.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-2 text-center text-xs font-semibold tracking-wide text-slate-500">
                    Skala Dampak
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Criteria Strip */}
          <div className="mt-5 grid grid-cols-2 gap-2 border-t border-slate-200 pt-4 sm:grid-cols-4 lg:grid-cols-5">
            {levelCriteria.map((item) => (
              <div key={item.label} className="space-y-1">
                <RiskBadge score={item.score} mode={mode} compact />
                <div className="font-mono text-[11px] font-medium text-slate-700 tabular-nums">
                  Skor {item.range}
                </div>
                <p className="text-[11px] leading-snug text-slate-500">{item.note}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Selected Cell / Priority Risk Feed */}
        <div className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 xl:col-span-5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {selectedCell
                  ? `Risiko pada Sel (K:${selectedCell.k} × D:${selectedCell.d} = ${selectedCell.k * selectedCell.d})`
                  : `Daftar Risiko Prioritas (Skor ≥ ${policy.riskAppetite})`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {selectedCell
                  ? `${activeCellRisks.length} risiko teridentifikasi pada koordinat matriks ini.`
                  : `Tersinkronisasi otomatis ke modul 1.3, 2.3, dan Helper Risiko Prioritas.`}
              </p>
            </div>
            {selectedCell && (
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Tampilkan Prioritas
              </button>
            )}
          </div>

          <div className="mt-4 flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[430px]">
            {activeCellRisks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-600/70" />
                <p className="mt-2 text-sm font-medium text-slate-800">
                  Tidak ada risiko pada kategori ini
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500">
                  Pilih sel lain pada matriks atau ubah nilai Risk Appetite untuk meninjau daftar risiko.
                </p>
              </div>
            ) : (
              activeCellRisks.map((item) => (
                <div key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">{item.code}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.level}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.pemilik}</span>
                      </div>
                      <p className="text-sm leading-snug text-slate-800">{item.uraian}</p>
                    </div>
                    <RiskBadge score={item.skor} mode={mode} compact isPriority={item.isPriority} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-500 tabular-nums">
                      Dampak {item.dampak} × Kemungkinan {item.kemungkinan}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          item.isPriority
                            ? item.level === 'Strategis'
                              ? 'rtp-strategis'
                              : 'rtp-operasional'
                            : item.targetSheet
                        )
                      }
                      className="font-medium text-[#0F2942] hover:underline"
                    >
                      {item.isPriority ? 'Kelola RTP →' : 'Lihat Detail →'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Dasar Hukum & Kriteria Skala */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-[#0F2942]" />
              <h2 className="text-base font-semibold text-slate-900">
                Dasar Hukum & Pedoman Penyelenggaraan
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('dasar-hukum')}
              className="text-xs font-semibold text-[#0F2942] hover:underline whitespace-nowrap"
            >
              Kelola Dasar Hukum →
            </button>
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {(() => {
              const policyLegal = data.legalBases.filter(
                (lb) => lb.kategori === 'kebijakan_risiko' || lb.target_modul.includes('kebijakan')
              );
              const list = policyLegal.length > 0 ? policyLegal : DASAR_HUKUM.map((d, i) => ({ ...d, id: `fb-${i}` }));
              return list.map((reg) => (
                <div key={reg.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="font-mono text-xs font-semibold text-[#0F2942]">{reg.nomor}</div>
                  <div className="mt-0.5 text-sm font-semibold text-slate-900">{reg.judul}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{reg.ringkasan}</p>
                </div>
              ));
            })()}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Info className="h-4 w-4 text-[#0F2942]" />
            <h2 className="text-base font-semibold text-slate-900">
              Pedoman Kriteria Skala {mode === '4x4' ? '4×4 (PERBUP 42/2022)' : '5×5 (Rekomendasi BPKP)'}
            </h2>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-700">Skala Dampak (1–{maxScale})</h3>
              <div className="mt-2 divide-y divide-slate-100 text-xs">
                {scaleLegend.dampak.map((item) => (
                  <div key={item.nilai} className="py-2">
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono mr-1.5 text-[#0F2942]">{item.nilai}.</span>
                      {item.label}
                    </div>
                    <p className="mt-0.5 text-slate-500">{item.deskripsi}</p>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-700">Skala Kemungkinan (1–{maxScale})</h3>
              <div className="mt-2 divide-y divide-slate-100 text-xs">
                {scaleLegend.kemungkinan.map((item) => (
                  <div key={item.nilai} className="py-2">
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono mr-1.5 text-[#0F2942]">{item.nilai}.</span>
                      {item.label}
                    </div>
                    <p className="mt-0.5 text-slate-500">{item.deskripsi}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
