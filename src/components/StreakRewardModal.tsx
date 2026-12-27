import React from 'react';
import { Sparkles, X } from 'lucide-react';
import { StreakFlameBadge, getStreakTierVisual } from './StreakFlameBadge';

export interface DailyReward {
  streak: number;
  totalPoints: number;
  milestone: boolean;
}

interface StreakRewardModalProps {
  reward: DailyReward | null;
  unlockCredits: number;
  onClose: () => void;
  onUnlockVariations: () => void;
}

export const StreakRewardModal: React.FC<StreakRewardModalProps> = ({
  reward,
  unlockCredits,
  onClose,
  onUnlockVariations,
}) => {
  if (!reward) return null;
  const tier = getStreakTierVisual(reward.streak);

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-reward-title"
        className="relative w-full max-w-sm overflow-hidden rounded-lg border border-[#323a46] bg-[#191d24] p-6 text-center shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close daily reward"
          className="absolute right-3 top-3 z-10 rounded p-1.5 text-slate-400 hover:bg-[#212731] hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="relative">
          <div className="mx-auto flex h-24 w-24 items-center justify-center">
            <StreakFlameBadge streak={reward.streak} size="lg" />
          </div>

          <p className={`mt-2 text-xs font-semibold uppercase tracking-wider ${tier.textColorClass}`}>
            {tier.label}
          </p>
          <h2 id="daily-reward-title" className="mt-1 text-2xl font-bold text-slate-100 tabular-nums">
            Day {reward.streak} Streak!
          </h2>

          {reward.milestone && (
            <p className="mt-1 text-xs text-slate-400">Milestone reached · {reward.streak} days</p>
          )}

          <div className="mt-4 rounded border border-[#272e39] bg-[#12151a] p-3.5">
            <p className="flex items-center justify-center gap-1.5 text-lg font-bold text-teal-400">
              <Sparkles className="h-4 w-4" /> +4 Points
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Total Points <strong className="ml-1 text-slate-100 tabular-nums">{reward.totalPoints}</strong>
            </p>
          </div>

          {unlockCredits > 0 && (
            <div className="mt-3 rounded border border-[#272e39] bg-[#161a21] p-3">
              <p className="text-xs font-medium text-slate-200">
                You have {unlockCredits} variation unlock {unlockCredits === 1 ? 'credit' : 'credits'} available.
              </p>
              <button
                type="button"
                onClick={onUnlockVariations}
                className="mt-2.5 w-full rounded bg-[#248277] hover:bg-[#2b9a8d] px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                Unlock Variations
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="mt-3 w-full rounded border border-[#272e39] bg-[#161a21] hover:bg-[#212731] px-4 py-2 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            Continue
          </button>
        </div>
      </section>
    </div>
  );
};
