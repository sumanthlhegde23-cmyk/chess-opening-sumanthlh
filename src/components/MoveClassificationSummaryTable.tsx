import React from 'react';
import {
  Star,
  Check,
  BookOpen,
  BarChart3,
  Loader2,
  Info,
  ArrowRight,
} from 'lucide-react';
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  MoveClassification,
  MoveClassificationSummary,
} from '../utils/moveClassifier';

interface MoveClassificationIconProps {
  classification: MoveClassification;
  size?: 'xs' | 'sm' | 'md';
}

/**
 * Chess.com-inspired circular move classification icon:
 * - Brilliant: Cyan/Blue circle with white "!!"
 * - Great: Dark blue circle with white "!"
 * - Best: Green circle with WHITE STAR inside
 * - Good: Green circle with white checkmark (✓)
 * - Book: Brown circle with Book icon
 * - Inaccuracy: Yellow circle with "?!"
 * - Mistake: Orange circle with "?"
 * - Blunder: Red circle with "??"
 * - Forced: Slate circle with "→"
 */
export const MoveClassificationIcon: React.FC<MoveClassificationIconProps> = ({
  classification,
  size = 'sm',
}) => {
  const sizeClass =
    size === 'xs'
      ? 'h-4 w-4 text-[9px]'
      : size === 'md'
      ? 'h-6 w-6 text-[11px]'
      : 'h-5 w-5 text-[10px]';

  const iconSvgClass =
    size === 'xs' ? 'h-2.5 w-2.5' : size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  switch (classification) {
    case 'brilliant':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-cyan-500 font-black tracking-tighter text-white shadow-sm ring-1 ring-cyan-300/80`}
        >
          !!
        </span>
      );
    case 'great':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-blue-700 font-black text-white shadow-sm ring-1 ring-blue-400/80`}
        >
          !
        </span>
      );
    case 'best':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-1 ring-emerald-300/80`}
        >
          <Star className={`${iconSvgClass} fill-white text-white`} />
        </span>
      );
    case 'excellent':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-teal-500 text-white shadow-sm ring-1 ring-teal-300/80`}
        >
          <Check className={`${iconSvgClass} stroke-[3] text-white`} />
        </span>
      );
    case 'good':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-green-600 text-white shadow-sm ring-1 ring-green-400/70`}
        >
          <Check className={`${iconSvgClass} stroke-[3] text-white`} />
        </span>
      );
    case 'book':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-[#8b5a2b] text-amber-100 shadow-sm ring-1 ring-[#c4925e]/80`}
        >
          <BookOpen className={`${iconSvgClass} text-amber-100`} />
        </span>
      );
    case 'inaccuracy':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-yellow-400 font-black tracking-tighter text-zinc-950 shadow-sm ring-1 ring-yellow-200/80`}
        >
          ?!
        </span>
      );
    case 'mistake':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-orange-500 font-black text-white shadow-sm ring-1 ring-orange-300/80`}
        >
          ?
        </span>
      );
    case 'blunder':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-red-600 font-black tracking-tighter text-white shadow-sm ring-1 ring-red-400/80`}
        >
          ??
        </span>
      );
    case 'forced':
      return (
        <span
          aria-hidden="true"
          className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-slate-600 text-white shadow-sm ring-1 ring-slate-400/70`}
        >
          <ArrowRight className={`${iconSvgClass} stroke-[2.75] text-white`} />
        </span>
      );
  }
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

  return (
    <span
      data-classification={classification}
      title={meta.description}
      className={`inline-flex items-center gap-1.5 rounded-full border font-bold whitespace-nowrap ${
        compact ? 'pl-1 pr-2 py-0.5 text-[10px]' : 'pl-1 pr-2.5 py-0.5 text-[11px]'
      } ${meta.badgeClass}`}
    >
      <MoveClassificationIcon classification={classification} size="xs" />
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
  subtitle = 'Your moves classified by engine evaluation & opening book',
  incompleteNotice = null,
  error = null,
  compact = false,
}) => {
  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  const displayRows: MoveClassification[] =
    summary && (summary.counts.forced ?? 0) > 0
      ? [...CLASSIFICATION_ORDER, 'forced']
      : CLASSIFICATION_ORDER;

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
              Analyzed Moves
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

      {/* Incomplete / partial analysis notice */}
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
              <span>Analyzing moves with Stockfish engine &amp; opening book...</span>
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

      {/* Classification Table (with dedicated Book Moves row) */}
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
              {displayRows.map((key) => {
                const meta = CLASSIFICATION_META[key];
                const count = summary.counts[key] ?? 0;

                return (
                  <tr
                    key={key}
                    data-testid={`summary-row-${key}`}
                    className="transition-colors hover:bg-white/[0.02]"
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <MoveClassificationIcon classification={key} size="md" />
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
