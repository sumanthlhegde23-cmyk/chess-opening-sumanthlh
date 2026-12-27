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
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a3a09a]">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-[#eceae6]">
            {variations.length} Variations
          </span>
          {!openingLocked && lockedCount > 0 && (
            <span className="text-[11px] text-[#d5a84c]">· {lockedCount} pro lines</span>
          )}
        </div>
        <span className="text-[11px]">Click a line to open on the analysis board</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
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
              className={`text-left p-3 rounded border transition-colors flex flex-col justify-between cursor-pointer ${
                isSelected
                  ? 'bg-[#2a9d8f]/15 border-[#2a9d8f]'
                  : 'bg-[#12151a] border-[#272e39] hover:bg-[#212731] hover:border-[#2a9d8f]/75'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] font-mono text-[#a3a09a]">{v.eco}</span>
                  {locked ? (
                    <span className="text-[10px] font-medium text-[#d5a84c] inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      {canUnlockWithPoints ? `${pointCost} pts` : 'Pro'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#78756f]">#{idx + 1}</span>
                  )}
                </div>

                <div
                  className={`text-xs font-semibold leading-snug line-clamp-2 ${
                    isSelected ? 'text-white' : locked ? 'text-[#a3a09a]' : 'text-[#eceae6]'
                  }`}
                  title={v.name}
                >
                  {v.name}
                </div>
              </div>

              <div className="mt-2.5 pt-1.5 border-t border-[#302e2c] flex items-center justify-between text-[11px] text-[#a3a09a]">
                <span>{v.moves.length} ply</span>
                {locked ? (
                  <span className="text-[#d5a84c] text-[10px]">
                    {canUnlockWithPoints ? 'Unlockable' : 'Locked'}
                  </span>
                ) : isCompleted ? (
                  <span
                    data-testid={`variation-completed-${v.id}`}
                    className="inline-flex items-center gap-1 font-medium text-teal-400"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#e6b422]" />
                    <span>Done</span>
                  </span>
                ) : (
                  <span className="font-mono text-[#78756f] truncate max-w-[70px]">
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
