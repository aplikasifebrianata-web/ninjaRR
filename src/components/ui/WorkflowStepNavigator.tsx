import React from 'react';
import { SheetId } from '../../types/risk';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';

export interface WorkflowStepDef {
  id: SheetId;
  code: string;
  label: string;
  group: string;
}

export const WORKFLOW_STEPS: WorkflowStepDef[] = [
  { id: 'ruang-lingkup', code: '0.1', label: '0. Ruang Lingkup', group: 'Konteks Awal' },
  { id: 'konteks-pemda', code: '0.2', label: '0. Konteks Pemda', group: 'Konteks Awal' },
  { id: 'konteks-strategis', code: '1.1', label: '1.1 Konteks Strategis', group: 'Strategis Lv. 1' },
  { id: 'identifikasi-strategis', code: '1.2', label: '1.2 Identifikasi Risiko Strategis', group: 'Strategis Lv. 1' },
  { id: 'rtp-strategis', code: '1.3', label: '1.3 Prioritas & RTP Strategis', group: 'Strategis Lv. 1' },
  { id: 'infokom-strategis', code: '1.4', label: '1.4 Infokom & Monitoring Strategis', group: 'Strategis Lv. 1' },
  { id: 'konteks-operasional', code: '2.1', label: '2.1 Konteks Operasional', group: 'Operasional Lv. 2' },
  { id: 'identifikasi-operasional', code: '2.2', label: '2.2 Identifikasi Risiko Operasional', group: 'Operasional Lv. 2' },
  { id: 'rtp-operasional', code: '2.3', label: '2.3 Prioritas & RTP Operasional', group: 'Operasional Lv. 2' },
  { id: 'infokom-operasional', code: '2.4', label: '2.4 Infokom & Monitoring Operasional', group: 'Operasional Lv. 2' },
];

export type NavDirection = 'fade' | 'next' | 'prev';

interface WorkflowStepNavigatorProps {
  activeSheet: SheetId;
  onNavigate: (sheet: SheetId, direction?: NavDirection) => void;
}

export const WorkflowStepNavigator: React.FC<WorkflowStepNavigatorProps> = ({
  activeSheet,
  onNavigate,
}) => {
  const currentIndex = WORKFLOW_STEPS.findIndex((s) => s.id === activeSheet);
  if (currentIndex === -1) return null;

  const prevStep = currentIndex > 0 ? WORKFLOW_STEPS[currentIndex - 1] : null;
  const nextStep =
    currentIndex < WORKFLOW_STEPS.length - 1 ? WORKFLOW_STEPS[currentIndex + 1] : null;
  const progressPercent = Math.round(((currentIndex + 1) / WORKFLOW_STEPS.length) * 100);

  return (
    <nav
      aria-label="Navigasi urutan pengisian kertas kerja"
      className="sticky top-[84px] z-30 glass-bar rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 transition-shadow"
    >
      <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[minmax(190px,auto)_1fr_minmax(190px,auto)] lg:items-center lg:gap-4">
        {/* Previous action button (Left on desktop, bottom-left on mobile via order) */}
        <div className="order-2 flex items-center justify-between gap-2 lg:order-1 lg:block">
          {prevStep ? (
            <button
              type="button"
              onClick={() => onNavigate(prevStep.id, 'prev')}
              className="group inline-flex max-w-[230px] items-center gap-2.5 rounded-xl border border-white/90 bg-white/80 px-3 py-2 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:bg-white hover:shadow-md focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100/90 text-slate-700 transition-all duration-200 group-hover:-translate-x-0.5 group-hover:bg-indigo-50 group-hover:text-indigo-700">
                <ArrowLeft className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-[10px] font-medium leading-tight text-slate-500">
                  Sebelumnya
                </span>
                <span className="block truncate text-xs font-semibold text-slate-900 group-hover:text-indigo-800">
                  {prevStep.label}
                </span>
              </span>
            </button>
          ) : (
            <div className="inline-flex items-center px-2 py-1.5 text-[11px] font-medium text-slate-400">
              <span>Tahap awal kertas kerja</span>
            </div>
          )}

          {/* Mobile-only Next button paired next to Previous */}
          <div className="lg:hidden">
            {nextStep ? (
              <button
                type="button"
                onClick={() => onNavigate(nextStep.id, 'next')}
                className="btn-glow group inline-flex max-w-[220px] items-center justify-end gap-2.5 px-4 py-2 text-right"
              >
                <span className="min-w-0">
                  <span className="block text-[10px] font-medium leading-tight text-sky-100/95">
                    Selanjutnya
                  </span>
                  <span className="block truncate text-xs font-semibold text-white">
                    {nextStep.label}
                  </span>
                </span>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('helper-prioritas', 'next')}
                className="btn-glow-emerald group inline-flex items-center justify-end gap-2 px-4 py-2 text-right"
              >
                <span className="min-w-0">
                  <span className="block text-[10px] font-medium leading-tight text-emerald-100">
                    Selesai 2.4
                  </span>
                  <span className="block truncate text-xs font-semibold text-white">
                    Rekap Prioritas
                  </span>
                </span>
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              </button>
            )}
          </div>
        </div>

        {/* Center: Compact interactive step progress bar & quick jump */}
        <div className="order-1 flex min-w-0 flex-col gap-1.5 lg:order-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2 text-slate-600">
              <span className="shrink-0 font-semibold text-slate-900">
                Tahap {currentIndex + 1}/{WORKFLOW_STEPS.length}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="truncate font-medium text-indigo-700">
                {WORKFLOW_STEPS[currentIndex].label}
              </span>
              <span className="hidden truncate text-[11px] text-slate-400 xl:inline">
                ({WORKFLOW_STEPS[currentIndex].group})
              </span>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-indigo-700">
              {progressPercent}%
            </span>
          </div>

          <div className="grid grid-cols-10 gap-1">
            {WORKFLOW_STEPS.map((step, idx) => {
              const isCurrent = idx === currentIndex;
              const isPast = idx < currentIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  title={`Lompat ke ${step.label}`}
                  onClick={() =>
                    onNavigate(
                      step.id,
                      idx > currentIndex ? 'next' : idx < currentIndex ? 'prev' : 'fade'
                    )
                  }
                  className="group relative flex flex-col items-center rounded py-0.5 focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                  <span
                    className={`h-1.5 w-full rounded-full transition-all duration-200 ${
                      isCurrent
                        ? 'bg-indigo-600 shadow-[0_0_10px_rgba(79,70,229,0.45)]'
                        : isPast
                          ? 'bg-indigo-400/75 group-hover:bg-indigo-500'
                          : 'bg-slate-200/90 group-hover:bg-indigo-300/80'
                    }`}
                  />
                  <span
                    className={`mt-0.5 hidden font-mono text-[10px] leading-tight tabular-nums transition-colors sm:block ${
                      isCurrent
                        ? 'font-bold text-indigo-700'
                        : isPast
                          ? 'text-slate-600 group-hover:text-indigo-700'
                          : 'text-slate-400 group-hover:text-slate-700'
                    }`}
                  >
                    {step.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Next action button (Right) */}
        <div className="hidden lg:order-3 lg:flex lg:justify-end">
          {nextStep ? (
            <button
              type="button"
              onClick={() => onNavigate(nextStep.id, 'next')}
              className="btn-glow group inline-flex max-w-[240px] items-center justify-end gap-2.5 px-4 py-2 text-right"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-medium leading-tight text-sky-100/95">
                  Selanjutnya
                </span>
                <span className="block truncate text-xs font-semibold text-white">
                  {nextStep.label}
                </span>
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/16 text-white transition-transform duration-200 group-hover:translate-x-0.5">
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('helper-prioritas', 'next')}
              className="btn-glow-emerald group inline-flex items-center justify-end gap-2.5 px-4 py-2 text-right"
            >
              <span className="min-w-0">
                <span className="block text-[10px] font-medium leading-tight text-emerald-100">
                  Pengisian 2.4 Selesai
                </span>
                <span className="block truncate text-xs font-semibold text-white">
                  Rekap Risiko Prioritas
                </span>
              </span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/16 text-white transition-transform duration-200 group-hover:translate-x-0.5">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
            </button>
          )}
        </div>
      </div>
    </nav>
  );
};
