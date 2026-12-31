import React, { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, Lock, Search, X } from 'lucide-react';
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
            className="rounded-md border border-[#272e39] bg-[#191d24] p-2 text-slate-400 transition-colors hover:bg-[#212731] hover:text-slate-100 cursor-pointer"
            aria-label="Back to main screen"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 id="all-openings-title" className="text-lg sm:text-xl font-semibold text-slate-100">
              Opening Library
            </h1>
            <p className="text-xs text-slate-400">
              {filteredOpenings.length} of {openings.length} openings
            </p>
          </div>
        </div>
      </div>

      {/* Search & Side Filter Bar */}
      <div className="klassy-card flex flex-col gap-2.5 rounded-lg border border-[#272e39] bg-[#191d24] p-2.5 sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            id="all-openings-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by opening name, ECO code, or category..."
            className="w-full rounded-md border border-[#272e39] bg-[#101318] py-2 pl-9 pr-8 text-sm text-slate-200 outline-none placeholder:text-slate-500 focus:border-[#2a9d8f]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        <div className="grid grid-cols-3 sm:flex rounded-md border border-[#272e39] bg-[#101318] p-0.5">
          {(['all', 'white', 'black'] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setSide(filter)}
              aria-pressed={side === filter}
              className={`rounded-xs px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                side === filter ? 'bg-[#248277] text-white font-semibold' : 'text-slate-400 hover:text-slate-100'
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
          const completedCount = opening.variations.filter((variation) =>
            completedVariationIds.includes(variation.id)
          ).length;
          const isOpeningCompleted =
            opening.variations.length > 0 && completedCount === opening.variations.length;

          return (
            <button
              key={opening.id}
              type="button"
              onClick={() => onSelectOpening(opening.id)}
              className="klassy-tile group flex flex-col justify-between rounded-lg border border-[#272e39] bg-[#191d24] p-3.5 text-left transition-colors hover:bg-[#1f252e] hover:border-[#2a9d8f]/75 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 border ${
                        opening.side === 'white'
                          ? 'bg-[#ebd3a8] border-[#c7ad8a]'
                          : 'bg-[#12151a] border-[#2a9d8f]'
                      }`}
                    />
                    <span className="font-mono text-xs font-medium text-slate-400">{opening.ecoCode}</span>
                    <span className="text-[11px] text-slate-500">· {classification}</span>
                  </div>
                  <h2 className="mt-1.5 text-sm font-semibold text-slate-100 group-hover:text-white truncate">
                    {opening.name}
                  </h2>
                  <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">{opening.category}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-slate-200 shrink-0 mt-0.5" />
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-[#212731] pt-2 text-[11px] text-slate-400">
                <span>
                  {completedCount > 0
                    ? `${completedCount}/${opening.variations.length} completed`
                    : `${opening.variations.length} variations`}
                </span>
                {isOpeningCompleted ? (
                  <span
                    data-testid={`opening-completed-${opening.id}`}
                    className="inline-flex items-center gap-1 font-medium text-teal-400"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
                    <span>Completed</span>
                  </span>
                ) : openingLocked ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Lock className="h-3 w-3" /> Pro
                  </span>
                ) : restrictedVariations ? (
                  <span className="text-slate-400">{restrictedVariations} pro lines</span>
                ) : (
                  <span className="text-teal-400">Open</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
      {filteredOpenings.length === 0 && (
        <p className="py-12 text-center text-sm text-slate-400">No openings match your search.</p>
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
          className="rounded-md border border-[#272e39] bg-[#191d24] p-2 text-slate-400 transition-colors hover:bg-[#212731] hover:text-slate-100 cursor-pointer"
          aria-label="Back to all openings"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono">{opening.ecoCode}</span>
            <span>·</span>
            <span>{opening.side === 'white' ? 'White opening' : 'Black defense'}</span>
          </div>
          <h1 id="opening-variations-title" className="text-lg sm:text-xl font-semibold text-slate-100">
            {opening.name}
          </h1>
        </div>
      </div>
    </div>

    {opening.accessType === 'PREMIUM' && !isOwner && userPlan === 'none' && (
      <div className="rounded-lg border border-[#c9a66b]/40 bg-[#191d24] px-3.5 py-2.5 text-xs text-amber-300">
        This opening is part of the Pro library. You can still unlock individual variations with earned points.
      </div>
    )}

    <div className="klassy-card rounded-lg border border-[#272e39] bg-[#191d24] p-3.5">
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
