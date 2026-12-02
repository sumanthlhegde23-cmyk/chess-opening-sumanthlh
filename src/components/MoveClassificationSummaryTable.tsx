import React from 'react';
import {
  Sparkles,
  Award,
  CheckCircle2,
  ThumbsUp,
  AlertCircle,
  AlertTriangle,
  XCircle,
  BarChart3,
  Loader2,
  Info,
} from 'lucide-react';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  MoveClassification,
  MoveClassificationSummary,
} from '../utils/moveClassifier';

const CLASSIFICATION_ICONS: Record<MoveClassification, React.FC<{ className?: string }>> = {
  brilliant: Sparkles,
  great: Award,
  best: CheckCircle2,
  good: ThumbsUp,
  inaccuracy: AlertCircle,
  mistake: AlertTriangle,
  blunder: XCircle,
};

interface MoveClassificationBadgeProps {
  classification: MoveClassification;
  compact?: boolean;
}

export const MoveClassificationBadge: React.FC<MoveClassificationBadgeProps> = ({
  classification,
  compact = false,
}) => {
  const meta = CLASSIFICATION_META[classification];
  const Icon = CLASSIFICATION_ICONS[classification];

  return (
    <span
      data-classification={classification}
      title={meta.description}
      className={`inline-flex items-center gap-1 rounded-full border font-bold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${meta.badgeClass}`}
    >
      <Icon className={compact ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'} />
      <span>{meta.badgeLabel}</span>
    </span>
  );
};

interface MoveClassificationSummaryTableProps {
  summary: MoveClassificationSummary | null;
  isLoading?: boolean;
  progress?: { completed: number; total: number } | null;
  title?: string;
  subtitle?: string;
  incompleteNotice?: string | null;
  error?: string | null;
  compact?: boolean;
}

export const MoveClassificationSummaryTable: React.FC<MoveClassificationSummaryTableProps> = ({
  summary,
  isLoading = false,
  progress = null,
  title = 'Performance Summary',
  subtitle = 'Your moves classified by engine evaluation',
  incompleteNotice = null,
  error = null,
  compact = false,
}) => {
  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <section
      aria-label={title}
      data-testid="move-classification-summary"
      className={`rounded-xl border border-zinc-800 bg-[#131620] shadow-lg overflow-hidden ${
        compact ? 'p-3' : 'p-4 sm:p-5'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3 mb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 shrink-0">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-black tracking-tight text-zinc-100">{title}</h3>
            <p className="text-[11px] text-zinc-400">{subtitle}</p>
          </div>
        </div>

        {summary && !isLoading && (
          <div className="rounded-lg border border-zinc-700/80 bg-zinc-900/80 px-2.5 py-1 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Your Moves
            </div>
            <div
              data-testid="summary-total-user-moves"
              className="font-mono text-sm font-black text-amber-300"
            >
              {summary.totalUserMoves}
            </div>
          </div>
        )}
      </div>

      {/* Incomplete / partial analysis notice (e.g. abandoned or in-progress puzzle) */}
      {incompleteNotice && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <Info className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <span>{incompleteNotice}</span>
        </div>
      )}

      {/* Error notice */}
      {error && (
        <div
          role="alert"
          className="mb-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Loading progress */}
      {isLoading && (
        <div className="space-y-2 py-3">
          <div className="flex items-center justify-between text-xs text-cyan-300">
            <span className="flex items-center gap-2 font-semibold">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span>Analyzing moves with Stockfish engine...</span>
            </span>
            {progress && progress.total > 0 && (
              <span className="font-mono font-bold">
                {progress.completed} / {progress.total} ({pct}%)
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-amber-400 transition-all duration-200"
              style={{ width: `${Math.max(8, pct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Classification Table */}
      {!isLoading && summary && (
        <div className="overflow-hidden rounded-lg border border-zinc-800/90 bg-[#0f121a]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-zinc-900/70 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                <th className="px-3 py-2">Move Classification</th>
                <th className="px-3 py-2 text-right">Number of Moves</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs">
              {CLASSIFICATION_ORDER.map((key) => {
                const meta = CLASSIFICATION_META[key];
                const Icon = CLASSIFICATION_ICONS[key];
                const count = summary.counts[key] ?? 0;

                return (
                  <tr
                    key={key}
                    data-testid={`summary-row-${key}`}
                    className="transition-colors hover:bg-white/[0.02]"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-md border shrink-0 ${meta.iconBgClass}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className={`font-bold ${meta.rowAccentClass}`}>
                          {meta.summaryLabel}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span
                        data-testid={`summary-count-${key}`}
                        className={`inline-flex min-w-[2rem] items-center justify-center rounded-md px-2 py-0.5 font-mono text-xs font-black ${
                          count > 0
                            ? `${meta.badgeClass} border`
                            : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
                        }`}
                      >
                        {count}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
