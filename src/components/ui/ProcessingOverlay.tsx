import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FileSearch, FileSpreadsheet, Sparkles, Upload } from 'lucide-react';

export type ProcessingKind = 'ai' | 'document' | 'upload' | 'export';

export interface ProcessingOverlayProps {
  open: boolean;
  kind?: ProcessingKind;
  title: string;
  subtitle?: string;
  steps?: string[];
  /** Optional deterministic progress for batch operations (e.g. 2 of 5 IKU) */
  currentCount?: number;
  totalCount?: number;
  /** Optional cancel handler for multi-item batch jobs */
  onCancel?: () => void;
  cancelling?: boolean;
}

export const ProcessingOverlay: React.FC<ProcessingOverlayProps> = ({
  open,
  kind = 'ai',
  title,
  subtitle,
  steps,
  currentCount,
  totalCount,
  onCancel,
  cancelling = false,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  useEffect(() => {
    if (!open) {
      setElapsedSec(0);
      setActiveStepIdx(0);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.clearInterval(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !steps || steps.length <= 1) return;
    const stepInterval = window.setInterval(() => {
      setActiveStepIdx((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 2200);
    return () => window.clearInterval(stepInterval);
  }, [open, steps]);

  if (!open || typeof document === 'undefined') return null;

  const isBatch =
    typeof currentCount === 'number' &&
    typeof totalCount === 'number' &&
    totalCount > 0;
  const batchPercent = isBatch
    ? Math.min(100, Math.max(8, Math.round((currentCount / totalCount) * 100)))
    : null;

  const CenterIcon =
    kind === 'document'
      ? FileSearch
      : kind === 'upload'
        ? Upload
        : kind === 'export'
          ? FileSpreadsheet
          : Sparkles;

  const activeStepText =
    steps && steps.length > 0 ? steps[Math.min(activeStepIdx, steps.length - 1)] : null;

  const content = (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="anim-backdrop-enter fixed inset-0 z-[120] flex h-dvh w-screen items-center justify-center overflow-hidden bg-slate-950/55 px-4 backdrop-blur-lg"
    >
      {/* Dynamic Centered Ambient Luminous Halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-tr from-blue-600/25 via-sky-400/20 to-indigo-500/25 blur-3xl animate-pulse"
      />

      {/* Centered Frosted Glass Card */}
      <div className="glass-mega anim-modal-enter relative w-full max-w-md overflow-hidden rounded-3xl border border-white/90 p-7 text-center shadow-[0_36px_90px_-14px_rgba(0,56,216,0.45)]">
        {/* Top luminous cobalt glow rim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 top-0 h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-blue-500 to-transparent"
        />

        {/* Dynamic Triple-Ring Orbital Loader */}
        <div className="relative mx-auto mb-5 flex h-24 w-24 items-center justify-center">
          {/* Soft expanding ripple */}
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-blue-500/15 animate-ping"
            style={{ animationDuration: '2.4s' }}
          />
          {/* Outer fast luminous arc */}
          <div
            aria-hidden="true"
            className="anim-loader-spin absolute inset-0 rounded-full border-[3px] border-blue-200/50 border-t-blue-600 border-r-sky-400"
          />
          {/* Middle counter-rotating dotted orbital */}
          <div
            aria-hidden="true"
            className="anim-loader-spin-reverse absolute inset-2.5 rounded-full border-[1.5px] border-dashed border-blue-500/70"
          />
          {/* Inner glowing royal-blue core matching .btn-glow */}
          <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-b from-[#1b65ff] via-[#0648f2] to-[#0038d8] text-white shadow-[0_12px_28px_-4px_rgba(0,66,232,0.62),inset_0_1px_1.5px_rgba(255,255,255,0.45),inset_0_-2px_6px_rgba(147,215,255,0.5)]">
            <CenterIcon className="relative z-10 h-6 w-6" />
            {kind === 'document' && (
              <div
                aria-hidden="true"
                className="anim-scan-beam absolute inset-x-1 h-1.5 rounded-full bg-sky-200/95 blur-[0.5px]"
              />
            )}
          </div>
        </div>

        {/* Dynamic Title & Live Active Stage */}
        <h3
          className="text-lg font-bold tracking-tight text-slate-950"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {title}
        </h3>
        {subtitle && (
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{subtitle}</p>
        )}

        {/* Luminous Cobalt Progress Sweep Bar */}
        <div className="mt-5">
          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-blue-100/90 shadow-inner">
            {batchPercent !== null ? (
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0038d8] via-[#1b65ff] to-[#38bdf8] shadow-[0_0_14px_rgba(27,101,255,0.75)] transition-all duration-300"
                style={{ width: `${batchPercent}%` }}
              />
            ) : (
              <div className="anim-progress-slide h-full w-2/5 rounded-full bg-gradient-to-r from-[#0038d8] via-[#38bdf8] to-[#1b65ff] shadow-[0_0_14px_rgba(27,101,255,0.75)]" />
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] font-medium tabular-nums text-slate-600">
            <span className="truncate pr-2 text-left text-blue-700">
              {isBatch
                ? `Progres ${currentCount} dari ${totalCount} item (${batchPercent}%)`
                : activeStepText ?? 'Sedang memproses...'}
            </span>
            <span className="shrink-0 text-slate-500">{elapsedSec} dtk</span>
          </div>
        </div>

        {/* Sequential Stage Checklist */}
        {steps && steps.length > 0 && (
          <div className="mt-4 space-y-2 rounded-2xl border border-blue-100/90 bg-white/75 p-3.5 text-left">
            {steps.map((step, idx) => {
              const isDone = idx < activeStepIdx;
              const isCurrent = idx === activeStepIdx;
              return (
                <div
                  key={step}
                  className={`flex items-center gap-2.5 text-xs transition-colors ${
                    isCurrent
                      ? 'font-semibold text-blue-800'
                      : isDone
                        ? 'text-slate-600'
                        : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] ${
                      isDone
                        ? 'bg-emerald-600 text-white'
                        : isCurrent
                          ? 'anim-loader-spin border-2 border-blue-600 border-t-transparent'
                          : 'border border-slate-300 bg-white'
                    }`}
                  >
                    {isDone && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span className="truncate">{step}</span>
                </div>
              );
            })}
          </div>
        )}

        {onCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={onCancel}
            className="mt-4 inline-flex items-center justify-center rounded-full border border-slate-300/90 bg-white/85 px-4 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
          >
            {cancelling ? 'Menghentikan & menyimpan progres...' : 'Hentikan & Simpan Progres'}
          </button>
        )}
      </div>
    </div>
  );

  return createPortal(content, document.body);
};
