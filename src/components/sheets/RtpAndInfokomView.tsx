import React, { useMemo, useState } from 'react';
import {
  InfokomMonitoringRecord,
  MatrixMode,
  OperationalRisk,
  RtpRecord,
  StrategicRisk,
} from '../../types/risk';
import {
  clampScale,
  computeRiskScore,
  getMaxScale,
  SCALE_LABELS_4X4,
  SCALE_LABELS_5X5,
} from '../../utils/riskLogic';
import { exportRowsToCsv } from '../../utils/storageAndCsv';
import { generateRtpWithAi } from '../../utils/aiClient';
import { RiskBadge } from '../ui/RiskBadge';
import { Modal } from '../ui/Modal';
import { ProcessingOverlay } from '../ui/ProcessingOverlay';
import { ArrowDownRight, Bot, CheckCircle2, Download, Loader2, Pencil, Search } from 'lucide-react';

type RiskBase = Pick<
  StrategicRisk | OperationalRisk,
  | 'id'
  | 'kode'
  | 'tahun'
  | 'no_risiko'
  | 'uraian_risiko'
  | 'uraian_sebab'
  | 'uraian_dampak'
  | 'pemilik_risiko'
  | 'skala_dampak'
  | 'skala_kemungkinan'
> & {
  iku?: string;
  indikator?: string;
};

interface RtpPriorityViewProps {
  levelLabel: 'Strategis' | 'Operasional';
  sheetCode: '1.3' | '2.3';
  sourceSheetCode: '1.2' | '2.2';
  risks: RiskBase[];
  rtpMap: Record<string, RtpRecord>;
  mode: MatrixMode;
  riskAppetite: number;
  opdName: string;
  onSaveRtp: (record: RtpRecord) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const RtpPriorityView: React.FC<RtpPriorityViewProps> = ({
  levelLabel,
  sheetCode,
  sourceSheetCode,
  risks,
  rtpMap,
  mode,
  riskAppetite,
  opdName,
  onSaveRtp,
  onNotify,
}) => {
  const maxScale = getMaxScale(mode);
  const scaleMeta = mode === '4x4' ? SCALE_LABELS_4X4 : SCALE_LABELS_5X5;

  const [search, setSearch] = useState('');
  // For 1.3 in 4x4 mode, default strictly to scores 12-16 as requested, with toggle to all >= riskAppetite
  const [thresholdMode, setThresholdMode] = useState<'HIGH_12_16' | 'APPETITE'>(
    sheetCode === '1.3' && mode === '4x4' ? 'HIGH_12_16' : 'APPETITE'
  );
  const [editingRisk, setEditingRisk] = useState<RiskBase | null>(null);
  const [formError, setFormError] = useState('');
  const [aiGeneratingModal, setAiGeneratingModal] = useState(false);
  const [aiRowLoadingId, setAiRowLoadingId] = useState<string | null>(null);
  const [aiBatchLoading, setAiBatchLoading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);

  const [form, setForm] = useState<Omit<RtpRecord, 'risk_id'>>({
    pengendalian_sudah_ada: '',
    celah_pengendalian: '',
    rencana_tindak_pengendalian: '',
    residual_skala_dampak: 2,
    residual_skala_kemungkinan: 1,
  });

  const activeMinScore =
    sheetCode === '1.3' && mode === '4x4' && thresholdMode === 'HIGH_12_16'
      ? 12
      : riskAppetite;

  const priorityRisks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return risks
      .filter((r) => {
        const score = computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode);
        if (sheetCode === '1.3' && mode === '4x4' && thresholdMode === 'HIGH_12_16') {
          return score >= 12 && score <= 16;
        }
        return score >= riskAppetite;
      })
      .filter((r) => {
        if (!q) return true;
        const rtp = rtpMap[r.id];
        return (
          `${r.kode}.${r.tahun}.${r.no_risiko}`.toLowerCase().includes(q) ||
          r.uraian_risiko.toLowerCase().includes(q) ||
          r.pemilik_risiko.toLowerCase().includes(q) ||
          (r.iku ?? '').toLowerCase().includes(q) ||
          (rtp?.rencana_tindak_pengendalian ?? '').toLowerCase().includes(q)
        );
      });
  }, [risks, rtpMap, mode, riskAppetite, search, sheetCode, thresholdMode]);

  const openEdit = (risk: RiskBase) => {
    const existing = rtpMap[risk.id];
    setEditingRisk(risk);
    setFormError('');
    setForm({
      pengendalian_sudah_ada: existing?.pengendalian_sudah_ada ?? '',
      celah_pengendalian: existing?.celah_pengendalian ?? '',
      rencana_tindak_pengendalian: existing?.rencana_tindak_pengendalian ?? '',
      residual_skala_dampak: existing
        ? clampScale(existing.residual_skala_dampak, mode)
        : Math.max(1, clampScale(risk.skala_dampak, mode) - 1),
      residual_skala_kemungkinan: existing
        ? clampScale(existing.residual_skala_kemungkinan, mode)
        : Math.max(1, clampScale(risk.skala_kemungkinan, mode) - 1),
      ai_generated: existing?.ai_generated,
      ai_generated_at: existing?.ai_generated_at,
    });
  };

  const handleAiGenerateForModal = async () => {
    if (!editingRisk) return;
    try {
      setAiGeneratingModal(true);
      setFormError('');
      const displayYear =
        editingRisk.tahun.length === 2 ? `20${editingRisk.tahun}` : editingRisk.tahun;
      const result = await generateRtpWithAi({
        kode_risiko: `${editingRisk.kode}.${displayYear}.${editingRisk.no_risiko}`,
        uraian_risiko: editingRisk.uraian_risiko,
        uraian_sebab: editingRisk.uraian_sebab,
        uraian_dampak: editingRisk.uraian_dampak,
        pemilik_risiko: editingRisk.pemilik_risiko,
        skala_dampak: clampScale(editingRisk.skala_dampak, mode),
        skala_kemungkinan: clampScale(editingRisk.skala_kemungkinan, mode),
        matrix_mode: mode,
        nama_opd: opdName,
      });
      setForm({
        pengendalian_sudah_ada: result.pengendalian_sudah_ada,
        celah_pengendalian: result.celah_pengendalian,
        rencana_tindak_pengendalian: result.rencana_tindak_pengendalian,
        residual_skala_dampak: clampScale(result.residual_skala_dampak, mode),
        residual_skala_kemungkinan: clampScale(result.residual_skala_kemungkinan, mode),
        ai_generated: true,
        ai_generated_at: new Date().toISOString(),
      });
      onNotify('Pengendalian, Celah, RTP & Ekspektasi Residual berhasil disusun otomatis oleh AI.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyusun RTP dengan AI.';
      setFormError(msg);
      onNotify(msg, true);
    } finally {
      setAiGeneratingModal(false);
    }
  };

  const handleAiGenerateRow = async (risk: RiskBase) => {
    try {
      setAiRowLoadingId(risk.id);
      const displayYear = risk.tahun.length === 2 ? `20${risk.tahun}` : risk.tahun;
      const result = await generateRtpWithAi({
        kode_risiko: `${risk.kode}.${displayYear}.${risk.no_risiko}`,
        uraian_risiko: risk.uraian_risiko,
        uraian_sebab: risk.uraian_sebab,
        uraian_dampak: risk.uraian_dampak,
        pemilik_risiko: risk.pemilik_risiko,
        skala_dampak: clampScale(risk.skala_dampak, mode),
        skala_kemungkinan: clampScale(risk.skala_kemungkinan, mode),
        matrix_mode: mode,
        nama_opd: opdName,
      });
      onSaveRtp({
        risk_id: risk.id,
        pengendalian_sudah_ada: result.pengendalian_sudah_ada,
        celah_pengendalian: result.celah_pengendalian,
        rencana_tindak_pengendalian: result.rencana_tindak_pengendalian,
        residual_skala_dampak: clampScale(result.residual_skala_dampak, mode),
        residual_skala_kemungkinan: clampScale(result.residual_skala_kemungkinan, mode),
        ai_generated: true,
        ai_generated_at: new Date().toISOString(),
      });
      onNotify(`RTP untuk ${risk.kode}.${displayYear}.${risk.no_risiko} berhasil diisi otomatis oleh AI.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyusun RTP dengan AI.', true);
    } finally {
      setAiRowLoadingId(null);
    }
  };

  const handleAiGenerateAllEmpty = async () => {
    const emptyTargets = priorityRisks.filter(
      (r) => !rtpMap[r.id]?.rencana_tindak_pengendalian?.trim()
    );
    const targets = emptyTargets.length > 0 ? emptyTargets : priorityRisks;
    if (targets.length === 0) return;

    try {
      setAiBatchLoading(true);
      setBatchProgress({ current: 0, total: targets.length });
      let count = 0;
      for (let i = 0; i < targets.length; i++) {
        const risk = targets[i];
        setBatchProgress({ current: i + 1, total: targets.length });
        const displayYear = risk.tahun.length === 2 ? `20${risk.tahun}` : risk.tahun;
        const result = await generateRtpWithAi({
          kode_risiko: `${risk.kode}.${displayYear}.${risk.no_risiko}`,
          uraian_risiko: risk.uraian_risiko,
          uraian_sebab: risk.uraian_sebab,
          uraian_dampak: risk.uraian_dampak,
          pemilik_risiko: risk.pemilik_risiko,
          skala_dampak: clampScale(risk.skala_dampak, mode),
          skala_kemungkinan: clampScale(risk.skala_kemungkinan, mode),
          matrix_mode: mode,
          nama_opd: opdName,
        });
        onSaveRtp({
          risk_id: risk.id,
          pengendalian_sudah_ada: result.pengendalian_sudah_ada,
          celah_pengendalian: result.celah_pengendalian,
          rencana_tindak_pengendalian: result.rencana_tindak_pengendalian,
          residual_skala_dampak: clampScale(result.residual_skala_dampak, mode),
          residual_skala_kemungkinan: clampScale(result.residual_skala_kemungkinan, mode),
          ai_generated: true,
          ai_generated_at: new Date().toISOString(),
        });
        count += 1;
      }
      onNotify(`AI berhasil menyusun RTP & ekspektasi residual untuk ${count} risiko prioritas.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyusun RTP massal dengan AI.', true);
    } finally {
      setAiBatchLoading(false);
      setBatchProgress(null);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRisk) return;
    if (
      form.residual_skala_dampak < 1 ||
      form.residual_skala_dampak > maxScale ||
      form.residual_skala_kemungkinan < 1 ||
      form.residual_skala_kemungkinan > maxScale
    ) {
      setFormError(`Skala residual harus berada pada rentang 1 hingga ${maxScale}.`);
      return;
    }
    onSaveRtp({
      risk_id: editingRisk.id,
      ...form,
    });
    const displayYear =
      editingRisk.tahun.length === 2 ? `20${editingRisk.tahun}` : editingRisk.tahun;
    onNotify(`RTP & Residual Risk untuk ${editingRisk.kode}.${displayYear}.${editingRisk.no_risiko} disimpan.`);
    setEditingRisk(null);
  };

  const liveResidual = computeRiskScore(
    form.residual_skala_dampak,
    form.residual_skala_kemungkinan,
    mode
  );

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {sheetCode} Risiko {levelLabel} Prioritas dan RTP {levelLabel}
            </h1>
            <p className="text-xs text-slate-500">
              {sheetCode === '1.3' && mode === '4x4' && thresholdMode === 'HIGH_12_16'
                ? 'Menarik otomatis risiko dari Sheet 1.2 sesuai IKU dengan Skala Risiko 12–16 (Sangat Tinggi).'
                : `Otomatis menarik seluruh risiko dari Sheet ${sourceSheetCode} dengan Skala Risiko ≥ ${activeMinScore}.`}
              {' · '}
              <span className="font-semibold text-emerald-700">
                {priorityRisks.filter((r) => rtpMap[r.id]?.ai_generated).length}/{priorityRisks.length} Tergenerate AI
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {sheetCode === '1.3' && mode === '4x4' && (
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setThresholdMode('HIGH_12_16')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    thresholdMode === 'HIGH_12_16'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Skor 12–16
                </button>
                <button
                  type="button"
                  onClick={() => setThresholdMode('APPETITE')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    thresholdMode === 'APPETITE'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ≥ {riskAppetite}
                </button>
              </div>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari risiko prioritas / RTP..."
                className="w-52 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={aiBatchLoading || priorityRisks.length === 0}
              onClick={handleAiGenerateAllEmpty}
              className={`btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs whitespace-nowrap ${
                aiBatchLoading ? 'btn-loading-shimmer' : ''
              }`}
            >
              {aiBatchLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menyusun RTP AI...
                </>
              ) : (
                <>
                  <Bot className="h-3.5 w-3.5" />
                  Isi RTP dengan AI
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  [
                    'Kode',
                    'No Risiko',
                    'Risiko',
                    'Sebab',
                    'Dampak',
                    'Pemilik',
                    'Uraian Pengendalian yang Sudah Ada',
                    'Celah Pengendalian',
                    'Rencana Tindak Pengendalian',
                    'Ekspektasi Skala Dampak',
                    'Ekspektasi Skala Kemungkinan',
                    'Ekspektasi Skala Risiko',
                  ],
                  priorityRisks.map((r) => {
                    const rtp = rtpMap[r.id];
                    const rd = rtp ? clampScale(rtp.residual_skala_dampak, mode) : '';
                    const rk = rtp ? clampScale(rtp.residual_skala_kemungkinan, mode) : '';
                    const displayYear = r.tahun.length === 2 ? `20${r.tahun}` : r.tahun;
                    return [
                      r.kode,
                      `${r.kode}.${displayYear}.${r.no_risiko}`,
                      r.uraian_risiko,
                      r.uraian_sebab,
                      r.uraian_dampak,
                      r.pemilik_risiko,
                      rtp?.pengendalian_sudah_ada ?? '',
                      rtp?.celah_pengendalian ?? '',
                      rtp?.rencana_tindak_pengendalian ?? '',
                      rd,
                      rk,
                      typeof rd === 'number' && typeof rk === 'number' ? rd * rk : '',
                    ];
                  }),
                  `${sheetCode.replace('.', '_')}_Risiko_Prioritas_RTP_${levelLabel}.csv`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                <th colSpan={6} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Sinkronisasi Risiko Prioritas (Read-Only dari Sheet {sourceSheetCode})
                </th>
                <th colSpan={3} className="border-r border-slate-200 bg-slate-200/50 px-3 py-2 text-center font-semibold">
                  Pengendalian & Rencana Tindak Pengendalian (AI)
                </th>
                <th colSpan={3} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Analisis Risiko Setelah RTP (Ekspektasi)
                </th>
                <th rowSpan={2} className="w-32 px-3 py-2 text-right font-semibold">
                  Aksi
                </th>
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                <th className="w-20 border-r border-slate-200 px-3 py-2 text-center">Kode</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2">No Risiko & IKU</th>
                <th className="w-52 border-r border-slate-200 px-3 py-2">Risiko & Skor Awal</th>
                <th className="w-44 border-r border-slate-200 px-3 py-2">Sebab</th>
                <th className="w-44 border-r border-slate-200 px-3 py-2">Dampak</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2">Pemilik</th>
                <th className="w-48 border-r border-slate-200 px-3 py-2">Pengendalian Sudah Ada</th>
                <th className="w-48 border-r border-slate-200 px-3 py-2">Celah Pengendalian</th>
                <th className="w-56 border-r border-slate-200 px-3 py-2">Rencana Tindak Pengendalian</th>
                <th className="w-20 border-r border-slate-200 px-3 py-2 text-center">D</th>
                <th className="w-20 border-r border-slate-200 px-3 py-2 text-center">K</th>
                <th className="w-40 border-r border-slate-200 px-3 py-2 text-center">Skala Risiko Residual</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {priorityRisks.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-12 text-center text-slate-500">
                    {sheetCode === '1.3' && mode === '4x4' && thresholdMode === 'HIGH_12_16'
                      ? 'Tidak ada risiko strategis pada Sheet 1.2 dengan Skala Risiko 12–16. Sesuaikan skala di 1.2 atau klik tombol "Semua ≥ ' +
                        riskAppetite +
                        '".'
                      : `Tidak ada risiko ${levelLabel.toLowerCase()} dengan skor ≥ ${activeMinScore}.`}
                  </td>
                </tr>
              ) : (
                priorityRisks.map((r) => {
                  const initialScore = computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode);
                  const rtp = rtpMap[r.id];
                  const rd = rtp ? clampScale(rtp.residual_skala_dampak, mode) : null;
                  const rk = rtp ? clampScale(rtp.residual_skala_kemungkinan, mode) : null;
                  const residualScore = rd !== null && rk !== null ? rd * rk : null;
                  const displayYear = r.tahun.length === 2 ? `20${r.tahun}` : r.tahun;

                  return (
                    <tr key={r.id} className="align-top hover:bg-slate-50/70">
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3 text-center font-mono font-bold text-[#0F2942]">
                        {r.kode}
                      </td>
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3">
                        <div className="font-mono font-semibold text-slate-900">
                          {r.kode}.{displayYear}.{r.no_risiko}
                        </div>
                        {rtp?.ai_generated ? (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            <span>Tergenerate AI</span>
                          </div>
                        ) : !rtp?.rencana_tindak_pengendalian ? (
                          <div className="mt-1 text-[11px] font-medium text-amber-700">
                            Belum Tergenerate
                          </div>
                        ) : null}
                        {(r.iku || r.indikator) && (
                          <div className="mt-1 text-[11px] text-slate-500 line-clamp-2" title={r.iku || r.indikator}>
                            IKU: {r.iku || r.indikator}
                          </div>
                        )}
                      </td>
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3">
                        <div className="font-medium text-slate-900">{r.uraian_risiko}</div>
                        <div className="mt-1.5">
                          <RiskBadge score={initialScore} mode={mode} compact isPriority />
                        </div>
                      </td>
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3 text-slate-600">
                        {r.uraian_sebab}
                      </td>
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3 text-slate-600">
                        {r.uraian_dampak}
                      </td>
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3 text-slate-700">
                        {r.pemilik_risiko}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">
                        {rtp?.pengendalian_sudah_ada || (
                          <span className="italic text-slate-400">Belum diisi</span>
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">
                        {rtp?.celah_pengendalian || (
                          <span className="italic text-slate-400">Belum diisi</span>
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-slate-900">
                        {rtp?.rencana_tindak_pengendalian || (
                          <span className="font-normal italic text-amber-700">Perlu penyusunan RTP</span>
                        )}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center font-mono font-semibold tabular-nums text-slate-800">
                        {rd ?? '—'}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center font-mono font-semibold tabular-nums text-slate-800">
                        {rk ?? '—'}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-center">
                        {residualScore !== null ? (
                          <div className="flex flex-col items-center gap-1">
                            <RiskBadge score={residualScore} mode={mode} compact />
                            <span className="inline-flex items-center gap-0.5 font-mono text-[11px] font-medium tabular-nums text-emerald-700">
                              <ArrowDownRight className="h-3 w-3" />
                              {initialScore} → {residualScore}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-col items-end gap-1.5">
                          <button
                            type="button"
                            disabled={aiRowLoadingId === r.id}
                            onClick={() => handleAiGenerateRow(r)}
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap disabled:opacity-50"
                          >
                            {aiRowLoadingId === r.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Bot className="h-3 w-3" />
                            )}
                            {aiRowLoadingId === r.id
                              ? 'AI...'
                              : rtp?.ai_generated
                                ? 'Generate Ulang'
                                : 'Isi AI'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(r)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit RTP
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit RTP Modal with AI Auto-Fill + Dropdown Scales 1..4 / 1..5 */}
      <Modal
        open={Boolean(editingRisk)}
        title={`Kelola RTP & Ekspektasi Residual — ${
          editingRisk
            ? `${editingRisk.kode}.${editingRisk.tahun.length === 2 ? `20${editingRisk.tahun}` : editingRisk.tahun}.${editingRisk.no_risiko}`
            : ''
        }`}
        subtitle={editingRisk?.uraian_risiko}
        onClose={() => setEditingRisk(null)}
        maxWidthClass="max-w-3xl"
      >
        {editingRisk && (
          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-slate-700">
              <div className="space-y-0.5">
                <div>
                  Pemilik: <strong className="text-slate-900">{editingRisk.pemilik_risiko}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <span>Skor Awal:</span>
                  <RiskBadge
                    score={computeRiskScore(editingRisk.skala_dampak, editingRisk.skala_kemungkinan, mode)}
                    mode={mode}
                    compact
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={aiGeneratingModal}
                onClick={handleAiGenerateForModal}
                className={`btn-glow inline-flex items-center gap-1.5 px-4 py-2 text-xs ${
                  aiGeneratingModal ? 'btn-loading-shimmer' : ''
                }`}
              >
                {aiGeneratingModal ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    AI sedang menyusun RTP...
                  </>
                ) : (
                  <>
                    <Bot className="h-3.5 w-3.5" />
                    Susun RTP Otomatis (AI)
                  </>
                )}
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Uraian Pengendalian yang Sudah Ada <span className="font-normal text-indigo-600">(AI)</span>
              </label>
              <textarea
                rows={2}
                required
                value={form.pengendalian_sudah_ada}
                onChange={(e) => setForm({ ...form, pengendalian_sudah_ada: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Celah Pengendalian <span className="font-normal text-indigo-600">(AI)</span>
              </label>
              <textarea
                rows={2}
                required
                value={form.celah_pengendalian}
                onChange={(e) => setForm({ ...form, celah_pengendalian: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Rencana Tindak Pengendalian (RTP) <span className="text-red-600">*</span>{' '}
                <span className="font-normal text-indigo-600">(AI)</span>
              </label>
              <textarea
                rows={3}
                required
                value={form.rencana_tindak_pengendalian}
                onChange={(e) => setForm({ ...form, rencana_tindak_pengendalian: e.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Skala Dampak Ekspektasi (1–{maxScale})
                </label>
                <select
                  value={form.residual_skala_dampak}
                  onChange={(e) => setForm({ ...form, residual_skala_dampak: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {scaleMeta.dampak.map((s) => (
                    <option key={s.nilai} value={s.nilai}>
                      {s.nilai} — {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Skala Kemungkinan Ekspektasi (1–{maxScale})
                </label>
                <select
                  value={form.residual_skala_kemungkinan}
                  onChange={(e) => setForm({ ...form, residual_skala_kemungkinan: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
                >
                  {scaleMeta.kemungkinan.map((s) => (
                    <option key={s.nilai} value={s.nilai}>
                      {s.nilai} — {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-center">
                <span className="text-xs font-semibold text-slate-700">
                  Skala Risiko Ekspektasi ({form.residual_skala_dampak} × {form.residual_skala_kemungkinan})
                </span>
                <div className="mt-1.5">
                  <RiskBadge score={liveResidual} mode={mode} />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRisk(null)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn-glow px-5 py-2 text-xs"
              >
                Simpan RTP
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ProcessingOverlay
        open={aiBatchLoading || aiGeneratingModal || Boolean(aiRowLoadingId)}
        kind="ai"
        title={`AI Sedang Menyusun Pengendalian & RTP (${sheetCode})`}
        subtitle="Menganalisis risiko prioritas, pengendalian eksisting, celah pengendalian, rencana tindak, dan ekspektasi skala risiko residual."
        currentCount={batchProgress?.current}
        totalCount={batchProgress?.total}
        steps={[
          'Mengevaluasi uraian risiko, sebab & dampak prioritas',
          'Mengidentifikasi pengendalian yang sudah ada & celah pengendalian',
          'Merumuskan Rencana Tindak Pengendalian (RTP) & proyeksi skor residual',
        ]}
      />
    </div>
  );
};

interface InfokomMonitoringViewProps {
  levelLabel: 'Strategis' | 'Operasional';
  sheetCode: '1.4' | '2.4';
  sourceRtpCode: '1.3' | '2.3';
  risks: RiskBase[];
  rtpMap: Record<string, RtpRecord>;
  infokomMap: Record<string, InfokomMonitoringRecord>;
  mode: MatrixMode;
  riskAppetite: number;
  onSaveInfokom: (record: InfokomMonitoringRecord) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const InfokomMonitoringView: React.FC<InfokomMonitoringViewProps> = ({
  levelLabel,
  sheetCode,
  sourceRtpCode,
  risks,
  rtpMap,
  infokomMap,
  mode,
  riskAppetite,
  onSaveInfokom,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [editingRisk, setEditingRisk] = useState<RiskBase | null>(null);
  const [form, setForm] = useState<Omit<InfokomMonitoringRecord, 'risk_id'>>({
    media_sarana: '',
    penyedia_informasi: '',
    penerima_informasi: '',
    rencana_waktu_infokom: 'TW I – TW IV 2027',
    realisasi_waktu_infokom: '',
    ket_infokom: '',
    metode_pemantauan: '',
    pj_pemantauan: '',
    rencana_waktu_pemantauan: 'TW I – TW IV 2027',
    realisasi_waktu_pemantauan: '',
    ket_pemantauan: '',
  });

  const priorityRisks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return risks
      .filter((r) => computeRiskScore(r.skala_dampak, r.skala_kemungkinan, mode) >= riskAppetite)
      .filter((r) => {
        if (!q) return true;
        const rtpText = rtpMap[r.id]?.rencana_tindak_pengendalian ?? '';
        const info = infokomMap[r.id];
        return (
          `${r.kode}.${r.tahun}.${r.no_risiko}`.toLowerCase().includes(q) ||
          rtpText.toLowerCase().includes(q) ||
          (info?.media_sarana ?? '').toLowerCase().includes(q) ||
          (info?.pj_pemantauan ?? '').toLowerCase().includes(q)
        );
      });
  }, [risks, rtpMap, infokomMap, mode, riskAppetite, search]);

  const openEdit = (risk: RiskBase) => {
    const existing = infokomMap[risk.id];
    setEditingRisk(risk);
    setForm({
      media_sarana: existing?.media_sarana ?? '',
      penyedia_informasi: existing?.penyedia_informasi ?? '',
      penerima_informasi: existing?.penerima_informasi ?? '',
      rencana_waktu_infokom: existing?.rencana_waktu_infokom ?? 'TW I – TW IV 2027',
      realisasi_waktu_infokom: existing?.realisasi_waktu_infokom ?? '',
      ket_infokom: existing?.ket_infokom ?? '',
      metode_pemantauan: existing?.metode_pemantauan ?? '',
      pj_pemantauan: existing?.pj_pemantauan ?? '',
      rencana_waktu_pemantauan: existing?.rencana_waktu_pemantauan ?? 'TW I – TW IV 2027',
      realisasi_waktu_pemantauan: existing?.realisasi_waktu_pemantauan ?? '',
      ket_pemantauan: existing?.ket_pemantauan ?? '',
    });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRisk) return;
    onSaveInfokom({
      risk_id: editingRisk.id,
      ...form,
    });
    onNotify(`Data Infokom & Pemantauan untuk ${editingRisk.kode}.${editingRisk.tahun}.${editingRisk.no_risiko} disimpan.`);
    setEditingRisk(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            {sheetCode} Infokom dan Monitoring RTP {levelLabel}
          </h1>
          <p className="text-xs text-slate-500">
            Merujuk otomatis Kegiatan Pengendalian (RTP) dari Sheet {sourceRtpCode} untuk pelaksanaan informasi, komunikasi, dan pemantauan triwulanan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kegiatan RTP, media, PJ..."
              className="w-60 rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-[#0F2942] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                [
                  'Kegiatan Pengendalian yang Dilakukan',
                  'Media/Bentuk Sarana Pengkomunikasian',
                  'Penyedia Informasi',
                  'Penerima Informasi',
                  'Rencana Waktu Pelaksanaan Infokom',
                  'Realisasi Waktu Pelaksanaan Infokom',
                  'Keterangan Infokom',
                  'Bentuk/Metode Pemantauan',
                  'Penanggung Jawab Pemantauan',
                  'Rencana Waktu Pemantauan',
                  'Realisasi Waktu Pemantauan',
                  'Keterangan Pemantauan',
                ],
                priorityRisks.map((r) => {
                  const rtp = rtpMap[r.id];
                  const info = infokomMap[r.id];
                  return [
                    rtp?.rencana_tindak_pengendalian || `[${r.kode}.${r.tahun}.${r.no_risiko}] Belum ada RTP`,
                    info?.media_sarana ?? '',
                    info?.penyedia_informasi ?? '',
                    info?.penerima_informasi ?? '',
                    info?.rencana_waktu_infokom ?? '',
                    info?.realisasi_waktu_infokom ?? '',
                    info?.ket_infokom ?? '',
                    info?.metode_pemantauan ?? '',
                    info?.pj_pemantauan ?? '',
                    info?.rencana_waktu_pemantauan ?? '',
                    info?.realisasi_waktu_pemantauan ?? '',
                    info?.ket_pemantauan ?? '',
                  ];
                }),
                `${sheetCode.replace('.', '_')}_Infokom_Monitoring_RTP_${levelLabel}.csv`
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1620px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                <th rowSpan={2} className="w-60 border-r border-slate-200 px-3 py-2 font-semibold">
                  Kegiatan Pengendalian yang Dilakukan (Dari {sourceRtpCode})
                </th>
                <th colSpan={6} className="border-r border-slate-200 bg-slate-200/50 px-3 py-2 text-center font-semibold">
                  Informasi dan Komunikasi
                </th>
                <th colSpan={5} className="border-r border-slate-200 px-3 py-2 text-center font-semibold">
                  Pemantauan RTP
                </th>
                <th rowSpan={2} className="w-24 px-3 py-2 text-right font-semibold">
                  Aksi
                </th>
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700">
                <th className="w-44 border-r border-slate-200 px-3 py-2">Media / Sarana</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2">Penyedia</th>
                <th className="w-36 border-r border-slate-200 px-3 py-2">Penerima</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Rencana Waktu</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Realisasi</th>
                <th className="w-40 border-r border-slate-200 px-3 py-2">Ket. / Bukti</th>
                <th className="w-44 border-r border-slate-200 px-3 py-2">Metode Pemantauan</th>
                <th className="w-32 border-r border-slate-200 px-3 py-2">PJ Pemantauan</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Rencana</th>
                <th className="w-28 border-r border-slate-200 px-3 py-2">Realisasi</th>
                <th className="w-40 border-r border-slate-200 px-3 py-2">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {priorityRisks.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-12 text-center text-slate-500">
                    Belum ada kegiatan pengendalian prioritas yang perlu dimonitor.
                  </td>
                </tr>
              ) : (
                priorityRisks.map((r) => {
                  const rtp = rtpMap[r.id];
                  const info = infokomMap[r.id];
                  return (
                    <tr key={r.id} className="align-top hover:bg-slate-50/70">
                      <td className="border-r border-slate-100 bg-slate-50/40 px-3 py-3">
                        <div className="font-mono text-[11px] font-semibold text-[#0F2942]">
                          {r.kode}.{r.tahun}.{r.no_risiko}
                        </div>
                        <div className="mt-1 font-medium text-slate-900">
                          {rtp?.rencana_tindak_pengendalian || (
                            <span className="font-normal italic text-amber-700">
                              RTP belum diisi pada Sheet {sourceRtpCode}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{info?.media_sarana || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{info?.penyedia_informasi || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{info?.penerima_informasi || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{info?.rencana_waktu_infokom || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-emerald-800">
                        {info?.realisasi_waktu_infokom || <span className="font-normal text-slate-400">Belum</span>}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{info?.ket_infokom || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{info?.metode_pemantauan || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{info?.pj_pemantauan || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-700">{info?.rencana_waktu_pemantauan || '—'}</td>
                      <td className="border-r border-slate-100 px-3 py-3 font-medium text-emerald-800">
                        {info?.realisasi_waktu_pemantauan || <span className="font-normal text-slate-400">Belum</span>}
                      </td>
                      <td className="border-r border-slate-100 px-3 py-3 text-slate-600">{info?.ket_pemantauan || '—'}</td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          <Pencil className="h-3 w-3" />
                          Update
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editingRisk)}
        title={`Infokom & Pemantauan RTP — ${editingRisk ? `${editingRisk.kode}.${editingRisk.tahun}.${editingRisk.no_risiko}` : ''}`}
        subtitle={editingRisk ? rtpMap[editingRisk.id]?.rencana_tindak_pengendalian || editingRisk.uraian_risiko : ''}
        onClose={() => setEditingRisk(null)}
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <fieldset className="space-y-3 border-b border-slate-200 pb-5">
            <legend className="text-xs font-bold text-[#0F2942]">1. Informasi dan Komunikasi</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Media / Bentuk Sarana Pengkomunikasian</label>
                <input
                  type="text"
                  required
                  value={form.media_sarana}
                  onChange={(e) => setForm({ ...form, media_sarana: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Penyedia Informasi</label>
                <input
                  type="text"
                  required
                  value={form.penyedia_informasi}
                  onChange={(e) => setForm({ ...form, penyedia_informasi: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Penerima Informasi</label>
                <input
                  type="text"
                  required
                  value={form.penerima_informasi}
                  onChange={(e) => setForm({ ...form, penerima_informasi: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Rencana Waktu Pelaksanaan (TW I–IV)</label>
                <input
                  type="text"
                  value={form.rencana_waktu_infokom}
                  onChange={(e) => setForm({ ...form, rencana_waktu_infokom: e.target.value })}
                  placeholder="Contoh: TW I – TW II 2027"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Realisasi Waktu Pelaksanaan</label>
                <input
                  type="text"
                  value={form.realisasi_waktu_infokom}
                  onChange={(e) => setForm({ ...form, realisasi_waktu_infokom: e.target.value })}
                  placeholder="Contoh: TW I 2027 (Terlaksana)"
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Keterangan / Tautan Bukti Dukung Infokom</label>
                <textarea
                  rows={2}
                  value={form.ket_infokom}
                  onChange={(e) => setForm({ ...form, ket_infokom: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-xs font-bold text-[#0F2942]">2. Pemantauan RTP</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">Bentuk / Metode Pemantauan yang Diperlukan</label>
                <input
                  type="text"
                  required
                  value={form.metode_pemantauan}
                  onChange={(e) => setForm({ ...form, metode_pemantauan: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Penanggung Jawab Pemantauan</label>
                <input
                  type="text"
                  required
                  value={form.pj_pemantauan}
                  onChange={(e) => setForm({ ...form, pj_pemantauan: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Rencana Waktu Pemantauan</label>
                <input
                  type="text"
                  value={form.rencana_waktu_pemantauan}
                  onChange={(e) => setForm({ ...form, rencana_waktu_pemantauan: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Realisasi Waktu Pemantauan</label>
                <input
                  type="text"
                  value={form.realisasi_waktu_pemantauan}
                  onChange={(e) => setForm({ ...form, realisasi_waktu_pemantauan: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Keterangan Hasil Pemantauan</label>
                <input
                  type="text"
                  value={form.ket_pemantauan}
                  onChange={(e) => setForm({ ...form, ket_pemantauan: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setEditingRisk(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="btn-glow px-5 py-2 text-xs"
            >
              Simpan Infokom & Monitoring
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
