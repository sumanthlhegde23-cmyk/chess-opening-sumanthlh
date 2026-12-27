import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Lock, Search } from 'lucide-react';
import { Opening, Variation } from '../types/chess';
import { PaidPlanTier, getOpeningClassification, isOpeningLocked, isVariationLocked } from '../utils/pricingLocks';
import { VariationSelector } from './VariationSelector';

interface AllOpeningsScreenProps {
  openings: Opening[];
  userPlan: PaidPlanTier;
  isOwner: boolean;
  totalPoints?: number;
  completedVariationIds?: string[];
  onBack: () => void;
  onSelectOpening: (openingId: string) => void;
}

export const AllOpeningsScreen: React.FC<AllOpeningsScreenProps> = ({
  openings,
  userPlan,
  isOwner,
  completedVariationIds = [],
  onBack,
  onSelectOpening,
}) => {
  const [query, setQuery] = useState('');
  const [side, setSide] = useState<'all' | 'white' | 'black'>('all');
  const filteredOpenings = useMemo(
    () =>
      openings.filter((opening) => {
        if (side !== 'all' && opening.side !== side) return false;
        return `${opening.name} ${opening.ecoCode} ${opening.category}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      }),
    [openings, query, side]
  );

  return (
    <section aria-labelledby="all-openings-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded border border-[#3f3022] bg-[#231a12] p-2 text-[#c7ad8a] transition-colors hover:bg-[#2e2318] hover:text-[#fff8eb] cursor-pointer"
            aria-label="Back to main screen"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 id="all-openings-title" className="text-xl font-semibold text-white">
              Opening Library
            </h1>
            <p className="text-xs text-[#a3a09a]">
              {filteredOpenings.length} of {openings.length} openings
            </p>
          </div>
        </div>
      </div>

      {/* Search & Side Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded border border-[#3f3022] bg-[#231a12] p-2.5 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9c8262]" />
          <input
            id="all-openings-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by opening name, ECO code, or category..."
            className="w-full rounded border border-[#3f3022] bg-[#140e09] py-2 pl-9 pr-3 text-sm text-[#f3e3c8] outline-none placeholder:text-[#7d664c] focus:border-[#e6b422]"
          />
        </label>
        <div className="flex rounded border border-[#3f3022] bg-[#140e09] p-0.5">
          {(['all', 'white', 'black'] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setSide(filter)}
              aria-pressed={side === filter}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                side === filter ? 'bg-[#b58863] text-[#18120c] font-bold' : 'text-[#c7ad8a] hover:text-[#fff8eb]'
              }`}
            >
              {filter === 'all' ? 'All' : filter === 'white' ? 'White' : 'Black'}
            </button>
          ))}
        </div>
      </div>

      {/* Clean Scannable Openings Grid */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredOpenings.map((opening) => {
          const openingLocked = isOpeningLocked(opening.id, userPlan, isOwner);
          const restrictedVariations = opening.variations.filter((_variation, index) =>
            isVariationLocked(index, userPlan, isOwner, opening.id)
          ).length;
          const classification = getOpeningClassification(opening.id);
          const isOpeningCompleted =
            opening.variations.length > 0 &&
            opening.variations.every((variation) => completedVariationIds.includes(variation.id));

          return (
            <button
              key={opening.id}
              type="button"
              onClick={() => onSelectOpening(opening.id)}
              className="group flex flex-col justify-between rounded border border-[#3f3022] bg-[#231a12] p-3.5 text-left transition-colors hover:bg-[#2e2318] hover:border-[#e6b422] cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 border ${
                        opening.side === 'white'
                          ? 'bg-[#eceae6] border-[#bababa]'
                          : 'bg-[#1d1b18] border-[#78756f]'
                      }`}
                    />
                    <span className="font-mono text-xs font-medium text-[#a3a09a]">{opening.ecoCode}</span>
                    <span className="text-[11px] text-[#78756f]">· {classification}</span>
                  </div>
                  <h2 className="mt-1.5 text-sm font-semibold text-white group-hover:text-white truncate">
                    {opening.name}
                  </h2>
                  <p className="mt-0.5 line-clamp-1 text-xs text-[#a3a09a]">{opening.category}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-[#78756f] group-hover:text-[#eceae6] shrink-0 mt-0.5" />
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-[#302e2c] pt-2 text-[11px] text-[#a3a09a]">
                <span>{opening.variations.length} variations</span>
                {isOpeningCompleted ? (
                  <span
                    data-testid={`opening-completed-${opening.id}`}
                    className="inline-flex items-center gap-1 font-medium text-[#629924]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#629924]" />
                    <span>Completed</span>
                  </span>
                ) : openingLocked ? (
                  <span className="inline-flex items-center gap-1 text-[#d5a84c]">
                    <Lock className="h-3 w-3" /> Pro
                  </span>
                ) : restrictedVariations ? (
                  <span className="text-[#a3a09a]">{restrictedVariations} pro lines</span>
                ) : (
                  <span className="text-[#e6b422]">Open</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
      {filteredOpenings.length === 0 && (
        <p className="py-12 text-center text-sm text-[#a3a09a]">No openings match your search.</p>
      )}
    </section>
  );
};

interface OpeningVariationsScreenProps {
  opening: Opening;
  selectedVariationId: string;
  userPlan: PaidPlanTier;
  isOwner: boolean;
  totalPoints: number;
  unlockedVariationIds: string[];
  completedVariationIds?: string[];
  onBack: () => void;
  onOpenVariation: (variationId: string) => void;
  onLockedVariationClick: (variation: Variation, index: number) => void;
}

export const OpeningVariationsScreen: React.FC<OpeningVariationsScreenProps> = ({
  opening,
  selectedVariationId,
  userPlan,
  isOwner,
  totalPoints,
  unlockedVariationIds,
  completedVariationIds = [],
  onBack,
  onOpenVariation,
  onLockedVariationClick,
}) => (
  <section aria-labelledby="opening-variations-title" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="rounded border border-[#383530] bg-[#262421] p-2 text-[#bababa] transition-colors hover:bg-[#302e2c] hover:text-white cursor-pointer"
          aria-label="Back to all openings"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <div className="flex items-center gap-2 text-xs text-[#a3a09a]">
            <span className="font-mono">{opening.ecoCode}</span>
            <span>·</span>
            <span>{opening.side === 'white' ? 'White opening' : 'Black defense'}</span>
          </div>
          <h1 id="opening-variations-title" className="text-xl font-semibold text-white">
            {opening.name}
          </h1>
        </div>
      </div>
    </div>

    {opening.accessType === 'PREMIUM' && !isOwner && userPlan === 'none' && (
      <div className="rounded border border-[#5c4b27] bg-[#262421] px-3 py-2 text-xs text-[#d5a84c]">
        This opening is part of the Pro library. You can still unlock individual variations with earned points.
      </div>
    )}

    <div className="rounded border border-[#3f3022] bg-[#231a12] p-3.5">
      <VariationSelector
        variations={opening.variations}
        openingId={opening.id}
        openingLocked={false}
        selectedVariationId={selectedVariationId}
        onSelectVariation={onOpenVariation}
        userPlan={userPlan}
        isOwner={isOwner}
        unlockedVariationIds={unlockedVariationIds}
        completedVariationIds={completedVariationIds}
        totalPoints={totalPoints}
        onLockedVariationClick={onLockedVariationClick}
      />
    </div>
  </section>
);
