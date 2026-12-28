import React from 'react';
import { MatrixMode } from '../../types/risk';
import { getRiskLevel } from '../../utils/riskLogic';

interface RiskBadgeProps {
  score: number;
  mode: MatrixMode;
  compact?: boolean;
  isPriority?: boolean;
}

export const RiskBadge: React.FC<RiskBadgeProps> = ({
  score,
  mode,
  compact = false,
  isPriority = false,
}) => {
  const level = getRiskLevel(score, mode);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-semibold tabular-nums whitespace-nowrap ${level.bgClass} ${level.textClass} ${level.borderClass}`}
      title={`Skor Risiko: ${score} (${level.label})${isPriority ? ' — Risiko Prioritas' : ''}`}
    >
      <span className="font-mono">{score}</span>
      <span aria-hidden="true" className="opacity-50">·</span>
      <span>{compact ? level.shortLabel : level.label}</span>
    </span>
  );
};
