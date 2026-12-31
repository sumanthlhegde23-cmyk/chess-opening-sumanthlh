import React from 'react';
import { Variation } from '../types/chess';
import { Lock } from 'lucide-react';
import { PaidPlanTier, isVariationLocked } from '../utils/pricingLocks';

interface VariationSelectorProps {
  variations: Variation[];
  openingId: string;
  openingLocked: boolean;
  selectedVariationId: string;
  onSelectVariation: (variationId: string) => void;
  userPlan: PaidPlanTier;
  totalPoints?: number;
  unlockedVariationIds?: string[];
  completedVariationIds?: string[];
  isOwner?: boolean;
  onLockedVariationClick: (variation: Variation, index: number) => void;
}

export const VariationSelector: React.FC<VariationSelectorProps> = ({
  variations,
  openingId,
  openingLocked,
  selectedVariationId,
  onSelectVariation,
  userPlan,
  totalPoints = 0,
  unlockedVariationIds = [],
  completedVariationIds = [],
  isOwner = false,
  onLockedVariationClick,
}) => {
  const lockedCount = variations.filter(
    (variation, index) =>
      isVariationLocked(index, userPlan, isOwner, openingId) &&
      !unlockedVariationIds.includes(variation.id)
  ).length;

  return (
    <div id="variation-selector" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-slate-100">
            {variations.length} Variations
          </span>
          {!openingLocked && lockedCount > 0 && (
            <span className="text-[11px] text-amber-300">· {lockedCount} pro lines</span>
          )}
        </div>
        <span className="text-[11px]">Tap a line to open on the study board</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {variations.map((v, idx) => {
          const isSelected = v.id === selectedVariationId;
          const isCompleted = completedVariationIds.includes(v.id);
          const locked =
            isVariationLocked(idx, userPlan, isOwner, openingId) &&
            !unlockedVariationIds.includes(v.id);
          const pointCost = v.pointUnlockCost || 100;
          const canUnlockWithPoints = locked && v.isPointUnlockable !== false && totalPoints >= pointCost;

          return (
            <button
              key={v.id}
              id={`variation-btn-${v.id}`}
              type="button"
              onClick={() => {
                if (locked) {
                  onLockedVariationClick(v, idx);
                } else {
                  onSelectVariation(v.id);
                }
              }}
              className={`klassy-tile text-left p-3.5 rounded-lg border transition-colors flex flex-col justify-between cursor-pointer ${
                isSelected
                  ? 'bg-[#2a9d8f]/15 border-[#2a9d8f]'
                  : 'bg-[#12151a] border-[#272e39] hover:bg-[#1f252e] hover:border-[#2a9d8f]/75'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] font-mono text-slate-400">{v.eco}</span>
                  {locked ? (
                    <span className="text-[10px] font-medium text-amber-300 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      {canUnlockWithPoints ? `${pointCost} pts` : 'Pro'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">#{idx + 1}</span>
                  )}
                </div>

                <div
                  className={`text-xs sm:text-[13px] font-semibold leading-snug line-clamp-2 ${
                    isSelected ? 'text-white' : locked ? 'text-slate-400' : 'text-slate-100'
                  }`}
                  title={v.name}
                >
                  {v.name}
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-[#212731] flex items-center justify-between text-[11px] text-slate-400">
                <span>{v.moves.length} ply</span>
                {locked ? (
                  <span className="text-amber-300 text-[10px]">
                    {canUnlockWithPoints ? 'Unlockable' : 'Locked'}
                  </span>
                ) : isCompleted ? (
                  <span
                    data-testid={`variation-completed-${v.id}`}
                    className="inline-flex items-center gap-1 font-medium text-teal-400"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
                    <span>Done</span>
                  </span>
                ) : (
                  <span className="font-mono text-slate-500 truncate max-w-[70px]">
                    {v.moves[v.moves.length - 1]}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
