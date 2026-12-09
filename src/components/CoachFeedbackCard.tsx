import React from 'react';
import { Sparkles, AlertTriangle } from 'lucide-react';
import { ClassifiedMoveResult } from '../utils/moveClassifier';
import { MoveClassificationIcon } from './MoveClassificationSummaryTable';

interface CoachFeedbackCardProps {
  classified: ClassifiedMoveResult;
}

/**
 * Structured Chess Coach Explanation Panel:
 * - For Brilliant, Great, Best, Book, Forced: displays only the relevant move explanation (no alternative clutter).
 * - For Good, Inaccuracy, Mistake, Blunder: displays two clear sections:
 *     1) YOUR MOVE — <CLASSIFICATION> (why it's good or what went wrong + concrete punishment if applicable)
 *     2) BEST MOVE — ENGINE SUGGESTION (exact notation, piece movement, and why the engine prefers it)
 */
export const CoachFeedbackCard: React.FC<CoachFeedbackCardProps> = ({ classified }) => {
  const { coachFeedback, classification } = classified;

  const playedBorderClass =
    classification === 'brilliant'
      ? 'border-cyan-400/45 bg-cyan-950/25'
      : classification === 'great'
      ? 'border-blue-500/45 bg-blue-950/25'
      : classification === 'best'
      ? 'border-emerald-500/40 bg-emerald-950/20'
      : classification === 'excellent'
      ? 'border-teal-500/40 bg-teal-950/20'
      : classification === 'book'
      ? 'border-[#a97142]/50 bg-[#3d2612]/25'
      : classification === 'good'
      ? 'border-lime-500/35 bg-lime-950/20'
      : classification === 'inaccuracy'
      ? 'border-yellow-400/45 bg-yellow-950/25'
      : classification === 'mistake'
      ? 'border-orange-500/50 bg-orange-950/25'
      : classification === 'blunder'
      ? 'border-red-500/55 bg-red-950/30'
      : 'border-slate-500/40 bg-slate-900/40';

  return (
    <div data-testid="coach-feedback-card" className="space-y-2.5">
      {/* Section 1: Actual Move Feedback */}
      <div className={`rounded-xl border p-3 space-y-1.5 ${playedBorderClass}`}>
        <div className="flex items-center gap-2">
          <MoveClassificationIcon classification={classification} size="sm" />
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-100">
            {coachFeedback.playedSectionTitle}
          </span>
        </div>
        <p className="text-xs sm:text-sm leading-relaxed text-zinc-200">
          {coachFeedback.playedExplanation}
        </p>
        {coachFeedback.punishmentNote && (
          <div className="flex items-start gap-1.5 rounded-lg bg-black/30 px-2.5 py-1.5 text-xs text-rose-200 border border-rose-500/30">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400 mt-0.5" />
            <span>{coachFeedback.punishmentNote}</span>
          </div>
        )}
      </div>

      {/* Section 2: Best Move Engine Suggestion (ONLY for Good, Inaccuracy, Mistake, Blunder) */}
      {coachFeedback.showBestMoveSuggestion && coachFeedback.bestMoveHeadline && (
        <div
          data-testid="coach-best-move-suggestion"
          className="rounded-xl border border-teal-400/45 bg-teal-950/25 p-3 space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-teal-300 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider text-teal-200">
                {coachFeedback.bestMoveSectionTitle || 'BEST MOVE — ENGINE SUGGESTION'}
              </span>
            </div>
            <span className="rounded-md border border-teal-400/50 bg-teal-500/15 px-2 py-0.5 font-mono text-xs font-black text-teal-200">
              {coachFeedback.bestMoveHeadline}
            </span>
          </div>
          {coachFeedback.bestMoveExplanation && (
            <p className="text-xs sm:text-sm leading-relaxed text-zinc-200">
              {coachFeedback.bestMoveExplanation}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
