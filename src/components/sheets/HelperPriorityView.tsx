import React, { useMemo, useState } from 'react';
import { RiskAppData, SheetId } from '../../types/risk';
import { clampScale, computeRiskScore, getMaxScale } from '../../utils/riskLogic';
import { exportRowsToCsv } from '../../utils/storageAndCsv';
import { RiskBadge } from '../ui/RiskBadge';
import { ArrowRight, Download } from 'lucide-react';

interface HelperPriorityViewProps {
  data: RiskAppData;
  onUpdateAppetite: (val: number) => void;
  onNavigate: (sheet: SheetId) => void;
}

export const HelperPriorityView: React.FC<HelperPriorityViewProps> = ({
  data,
  onUpdateAppetite,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'strategis' | 'operasional'>('strategis');
  const { matrixMode: mode, riskAppetite } = data.policy;
  const maxScale = getMaxScale(mode);

  const stratPriorities = useMemo(() => {
    return data.strategicRisks
      .map((r) => {
        const d = clampScale(r.skala_dampak, mode);
        const k = clampScale(r.skala_kemungkinan, mode);
        return { risk: r, d, k, score: d * k };
      })
      .filter((item) => item.score >= riskAppetite)
      .sort((a, b) => b.score - a.score);
  }, [data.strategicRisks, mode, riskAppetite]);

  const opsPriorities = useMemo(() => {
    return data.operationalRisks
      .map((r) => {
        const d = clampScale(r.skala_dampak, mode);
        const k = clampScale(r.skala_kemungkinan, mode);
        return { risk: r, d, k, score: d * k };
      })
      .filter((item) => item.score >= riskAppetite)
      .sort((a, b) => b.score - a.score);
  }, [data.operationalRisks, mode, riskAppetite]);

  const activeList = tab === 'strategis' ? stratPriorities : opsPriorities;
  const rtpLookup = tab === 'strategis' ? data.strategicRtp : data.operationalRtp;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">[HELPER] Rekapitulasi Risiko Prioritas</h1>
            <p className="text-xs text-slate-500">
              Filter otomatis real-time dari Sheet 1.2 (Strategis) dan Sheet 2.2 (Operasional) berdasarkan Risk Appetite aktif.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5">
              <label htmlFor="helper-appetite" className="text-xs font-medium text-slate-700 whitespace-nowrap">
                Risk Appetite (≥)
              </label>
              <input
                id="helper-appetite"
                type="number"
                min={1}
                max={maxScale * maxScale}
                value={riskAppetite}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(maxScale * maxScale, Number(e.target.value) || 1));
                  onUpdateAppetite(val);
                }}
                className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs font-semibold tabular-nums"
              />
            </div>

            <button
              type="button"
              onClick={() =>
                exportRowsToCsv(
                  [
                    'No Risiko',
                    'Uraian Risiko',
                    'Pemilik Risiko',
                    'Sebab',
                    'Dampak',
                    'Skala Dampak',
                    'Skala Kemungkinan',
                    'Skala Risiko',
                  ],
                  activeList.map(({ risk, d, k, score }) => [
                    `${risk.kode}.${risk.tahun}.${risk.no_risiko}`,
                    risk.uraian_risiko,
                    risk.pemilik_risiko,
                    risk.uraian_sebab,
                    risk.uraian_dampak,
                    d,
                    k,
                    score,
                  ]),
                  `HELPER_Risiko_Prioritas_${tab}.csv`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setTab('strategis')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'strategis' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Risiko Strategis Prioritas ({stratPriorities.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('operasional')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'operasional' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Risiko Operasional Prioritas ({opsPriorities.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(tab === 'strategis' ? 'rtp-strategis' : 'rtp-operasional')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2942] hover:underline"
          >
            Buka Sheet {tab === 'strategis' ? '1.3 RTP Strategis' : '2.3 RTP Operasional'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                <th className="w-28 px-3 py-3">No Risiko</th>
                <th className="w-64 px-3 py-3">Uraian Risiko</th>
                <th className="w-40 px-3 py-3">Pemilik Risiko</th>
                <th className="w-56 px-3 py-3">Sebab</th>
                <th className="w-56 px-3 py-3">Dampak</th>
                <th className="w-16 px-3 py-3 text-center">D</th>
                <th className="w-16 px-3 py-3 text-center">K</th>
                <th className="w-36 px-3 py-3 text-center">Skala Risiko</th>
                <th className="w-32 px-3 py-3 text-center">Status RTP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeList.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                    Tidak ada risiko {tab} dengan skor ≥ {riskAppetite}.
                  </td>
                </tr>
              ) : (
                activeList.map(({ risk, d, k, score }) => {
                  const rtp = rtpLookup[risk.id];
                  const hasRtp = Boolean(rtp?.rencana_tindak_pengendalian?.trim());
                  const resScore = hasRtp
                    ? computeRiskScore(rtp.residual_skala_dampak, rtp.residual_skala_kemungkinan, mode)
                    : null;
                  return (
                    <tr key={risk.id} className="align-top hover:bg-slate-50/70">
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                        {risk.kode}.{risk.tahun}.{risk.no_risiko}
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-900">{risk.uraian_risiko}</td>
                      <td className="px-3 py-3 text-slate-700">{risk.pemilik_risiko}</td>
                      <td className="px-3 py-3 text-slate-600">{risk.uraian_sebab}</td>
                      <td className="px-3 py-3 text-slate-600">{risk.uraian_dampak}</td>
                      <td className="px-3 py-3 text-center font-mono font-bold tabular-nums text-slate-900">{d}</td>
                      <td className="px-3 py-3 text-center font-mono font-bold tabular-nums text-slate-900">{k}</td>
                      <td className="px-3 py-3 text-center">
                        <RiskBadge score={score} mode={mode} compact isPriority />
                      </td>
                      <td className="px-3 py-3 text-center">
                        {hasRtp ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-emerald-700">RTP Terisi</div>
                            {resScore !== null && (
                              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                                Residual: {resScore}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="font-medium text-amber-700">Belum Diisi</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
