import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Target,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { BadMoveRefutation, MoveExplanation, Variation } from '../types/chess';

interface MoveExplanationPanelProps {
  variation: Variation;
  currentMoveIndex: number; // -1 for start position, 0 to moves.length - 1
  onSelectMove: (index: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  trainingMode: boolean;
  onToggleTrainingMode: () => void;
  activeRefutationBadMove?: string | null;
  onPreviewRefutation?: (refutation: BadMoveRefutation, fenBefore: string) => void;
  onStopRefutation?: () => void;
  userDeviationSan?: string | null;
  onResetDeviation?: () => void;
  customMoves?: string[];
  customMoveExplanations?: MoveExplanation[];
  gameHeaderInfo?: {
    title: string;
    white: string;
    black: string;
    event: string;
    year: number | string;
    result: string;
    synopsis?: string;
  };
}

export const MoveExplanationPanel: React.FC<MoveExplanationPanelProps> = ({
  variation,
  currentMoveIndex,
  onSelectMove,
  isPlaying,
  onTogglePlay,
  soundEnabled,
  onToggleSound,
  trainingMode,
  onToggleTrainingMode,
  activeRefutationBadMove,
  onPreviewRefutation,
  onStopRefutation,
  userDeviationSan,
  onResetDeviation,
  customMoves,
  customMoveExplanations,
  gameHeaderInfo,
}) => {
  const [analysisTab, setAnalysisTab] = useState<'all' | 'best' | 'mistakes'>('all');
  const activeDesktopMoveRef = useRef<HTMLButtonElement | null>(null);
  const activeMobileMoveRef = useRef<HTMLButtonElement | null>(null);
  const effectiveMoves = customMoves || variation.moves;
  const effectiveExplanations = customMoveExplanations || variation.moveExplanations;
  const totalMoves = effectiveExplanations.length;
  const currentExplanation: MoveExplanation | undefined =
    currentMoveIndex >= 0 ? effectiveExplanations[currentMoveIndex] : undefined;

  // Keep active move smoothly scrolled into view on both desktop table & mobile ribbon
  useEffect(() => {
    activeDesktopMoveRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    activeMobileMoveRef.current?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [currentMoveIndex]);

  const fenBefore =
    currentMoveIndex <= 0
      ? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
      : effectiveExplanations[currentMoveIndex - 1]?.fen ||
        'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  // Keyboard navigation shortcuts (Arrow keys, Home, End, Space)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (currentMoveIndex < totalMoves - 1) {
          onSelectMove(currentMoveIndex + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentMoveIndex >= 0) {
          onSelectMove(currentMoveIndex - 1);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        onSelectMove(-1);
      } else if (e.key === 'End') {
        e.preventDefault();
        onSelectMove(totalMoves - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        onTogglePlay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentMoveIndex, totalMoves, onSelectMove, onTogglePlay]);

  const movePairs: {
    moveNumber: number;
    white?: { index: number; notation: string };
    black?: { index: number; notation: string };
  }[] = [];
  for (let i = 0; i < effectiveMoves.length; i += 2) {
    const moveNumber = Math.floor(i / 2) + 1;
    movePairs.push({
      moveNumber,
      white: { index: i, notation: effectiveMoves[i] },
      black: i + 1 < effectiveMoves.length ? { index: i + 1, notation: effectiveMoves[i + 1] } : undefined,
    });
  }

  const renderQualityLabel = (quality?: string) => {
    switch (quality) {
      case 'best':
        return <span className="text-[11px] font-semibold text-teal-400">Best move</span>;
      case 'great':
        return <span className="text-[11px] font-semibold text-teal-300">Great move</span>;
      case 'critical':
        return <span className="text-[11px] font-semibold text-indigo-300">Critical</span>;
      default:
        return <span className="text-[11px] font-medium text-slate-400">Book</span>;
    }
  };

  const progressPct = totalMoves > 0 ? Math.max(0, Math.min(100, ((currentMoveIndex + 1) / totalMoves) * 100)) : 0;

  return (
    <div
      id="move-explanation-panel"
      className="klassy-card flex flex-col h-full bg-[#191d24] rounded-lg border border-[#272e39] overflow-hidden"
    >
      {/* Top Header: Variation Title + Mode / Voice Controls */}
      <div className="px-3.5 py-2.5 border-b border-[#272e39] bg-[#161a21] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono font-semibold text-slate-200">{variation.eco}</span>
            <span>·</span>
            <span className="tabular-nums">
              {currentMoveIndex + 1}/{totalMoves} ply
            </span>
          </div>
          <h2 className="text-sm font-semibold text-slate-100 truncate" title={variation.name}>
            {variation.name}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            id="toggle-training-mode-btn"
            type="button"
            onClick={onToggleTrainingMode}
            title={trainingMode ? 'Switch to Study Mode' : 'Switch to Interactive Practice Mode'}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors flex items-center gap-1.5 cursor-pointer ${
              trainingMode
                ? 'bg-[#248277] text-white border-[#2a9d8f]'
                : 'bg-[#191d24] text-slate-300 border-[#272e39] hover:bg-[#212731] hover:text-white'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            <span>{trainingMode ? 'Practice' : 'Study'}</span>
          </button>

          <button
            id="toggle-sound-btn"
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'Voice Coach: ON' : 'Voice Coach: OFF'}
            className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-[#191d24] text-slate-200 border-[#272e39] hover:bg-[#212731]'
                : 'bg-[#12151a] text-slate-500 border-[#272e39] hover:text-slate-300'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Subtle Progress Bar */}
      <div className="h-0.5 w-full bg-[#12151a]">
        <div
          className="h-full bg-[#2a9d8f] transition-[width] duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Mobile Playback Controls (immediately reachable right below board on phones) */}
      <div className="grid grid-cols-5 md:hidden border-b border-[#272e39] bg-[#161a21] divide-x divide-[#272e39]">
        <button
          type="button"
          onClick={() => onSelectMove(-1)}
          disabled={currentMoveIndex === -1}
          aria-label="Start position"
          className="min-h-[44px] flex items-center justify-center text-slate-400 active:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronsLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectMove(Math.max(-1, currentMoveIndex - 1))}
          disabled={currentMoveIndex === -1}
          aria-label="Previous move"
          className="min-h-[44px] flex items-center justify-center text-slate-300 active:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pause auto-play' : 'Auto-play'}
          className={`min-h-[44px] flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isPlaying
              ? 'bg-rose-500/20 text-rose-300'
              : 'text-teal-400 active:bg-[#212731]'
          }`}
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
        </button>
        <button
          type="button"
          onClick={() => onSelectMove(Math.min(totalMoves - 1, currentMoveIndex + 1))}
          disabled={currentMoveIndex === totalMoves - 1}
          aria-label="Next move"
          className="min-h-[44px] flex items-center justify-center text-slate-300 active:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => onSelectMove(totalMoves - 1)}
          disabled={currentMoveIndex === totalMoves - 1}
          aria-label="Final move"
          className="min-h-[44px] flex items-center justify-center text-slate-400 active:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile Compact Horizontal Move Ribbon */}
      <div className="md:hidden border-b border-[#272e39] bg-[#12151a] px-2.5 py-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 font-mono text-xs whitespace-nowrap">
          {effectiveMoves.map((notation, idx) => {
            const isActive = idx === currentMoveIndex;
            const moveNum = Math.floor(idx / 2) + 1;
            const isWhite = idx % 2 === 0;
            return (
              <React.Fragment key={idx}>
                {isWhite && (
                  <span className="text-[11px] text-slate-500 pl-1 select-none">{moveNum}.</span>
                )}
                <button
                  ref={isActive ? activeMobileMoveRef : null}
                  type="button"
                  onClick={() => onSelectMove(idx)}
                  className={`px-2 py-1 rounded transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#2a9d8f]/25 text-white font-bold ring-1 ring-[#2a9d8f]/60'
                      : 'text-slate-300 hover:bg-[#212731]'
                  }`}
                >
                  {notation}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Desktop Two-Column Notation Table */}
      <div className="hidden md:block border-b border-[#272e39] bg-[#12151a] max-h-44 overflow-y-auto">
        <div className="divide-y divide-[#191d24] font-mono text-xs">
          {movePairs.map((pair) => {
            const isWhiteActive = pair.white && pair.white.index === currentMoveIndex;
            const isBlackActive = pair.black && pair.black.index === currentMoveIndex;

            return (
              <div key={pair.moveNumber} className="grid grid-cols-12 items-center">
                <span className="col-span-2 px-2.5 py-1.5 text-[11px] text-slate-500 bg-[#161a21] border-r border-[#212731] select-none">
                  {pair.moveNumber}
                </span>
                {pair.white ? (
                  <button
                    ref={isWhiteActive ? activeDesktopMoveRef : null}
                    type="button"
                    onClick={() => onSelectMove(pair.white!.index)}
                    className={`col-span-5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                      isWhiteActive
                        ? 'bg-[#2a9d8f]/20 text-white font-bold'
                        : 'text-slate-200 hover:bg-[#212731]'
                    }`}
                  >
                    {pair.white.notation}
                  </button>
                ) : (
                  <span className="col-span-5" />
                )}
                {pair.black ? (
                  <button
                    ref={isBlackActive ? activeDesktopMoveRef : null}
                    type="button"
                    onClick={() => onSelectMove(pair.black!.index)}
                    className={`col-span-5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                      isBlackActive
                        ? 'bg-[#2a9d8f]/20 text-white font-bold'
                        : 'text-slate-400 hover:bg-[#212731] hover:text-white'
                    }`}
                  >
                    {pair.black.notation}
                  </button>
                ) : (
                  <span className="col-span-5" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Desktop Playback Controls Bar */}
      <div className="hidden md:grid grid-cols-5 border-b border-[#272e39] bg-[#161a21] divide-x divide-[#272e39]">
        <button
          id="nav-first-btn"
          type="button"
          onClick={() => onSelectMove(-1)}
          disabled={currentMoveIndex === -1}
          title="Start position (Home)"
          className="py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronsLeft className="w-4 h-4" />
        </button>
        <button
          id="nav-prev-btn"
          type="button"
          onClick={() => onSelectMove(Math.max(-1, currentMoveIndex - 1))}
          disabled={currentMoveIndex === -1}
          title="Previous move (Left Arrow)"
          className="py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          id="nav-autoplay-btn"
          type="button"
          onClick={onTogglePlay}
          title={isPlaying ? 'Pause (Space)' : 'Auto-play (Space)'}
          className={`py-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isPlaying
              ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
              : 'text-teal-400 hover:bg-[#212731]'
          }`}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
        </button>
        <button
          id="nav-next-btn"
          type="button"
          onClick={() => onSelectMove(Math.min(totalMoves - 1, currentMoveIndex + 1))}
          disabled={currentMoveIndex === totalMoves - 1}
          title="Next move (Right Arrow)"
          className="py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          id="nav-last-btn"
          type="button"
          onClick={() => onSelectMove(totalMoves - 1)}
          disabled={currentMoveIndex === totalMoves - 1}
          title="Final move (End)"
          className="py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
      </div>

      {/* Off-book Deviation Banner */}
      {userDeviationSan && (
        <div className="px-3.5 py-2 bg-rose-950/35 border-b border-rose-500/40 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-rose-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
            <span>
              Off-book: <strong className="font-mono text-white">{userDeviationSan}</strong>
            </span>
          </div>
          {onResetDeviation && (
            <button
              type="button"
              onClick={onResetDeviation}
              className="px-2.5 py-1 rounded-md bg-[#212731] hover:bg-[#2a313e] text-slate-100 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Back to Book</span>
            </button>
          )}
        </div>
      )}

      {/* Commentary & Explanations Body */}
      <div className="flex-1 p-3.5 overflow-y-auto space-y-3">
        {currentMoveIndex === -1 ? (
          <div className="space-y-3">
            {gameHeaderInfo ? (
              <div className="p-3 rounded-lg bg-[#12151a] border border-[#272e39] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-100">
                    {gameHeaderInfo.white} vs {gameHeaderInfo.black}
                  </span>
                  <span className="font-mono text-slate-200">{gameHeaderInfo.result}</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {gameHeaderInfo.event} · {gameHeaderInfo.year}
                </div>
                {gameHeaderInfo.synopsis && (
                  <p className="text-xs text-slate-300 leading-relaxed pt-1.5 border-t border-[#212731]">
                    {gameHeaderInfo.synopsis}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#12151a] border border-[#272e39] space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-400">
                  Overview
                </div>
                <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                  {variation.overview}
                </p>
              </div>
            )}

            {!gameHeaderInfo && variation.keyPlans && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-lg bg-[#12151a] border border-[#272e39] space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <span className="w-2 h-2 rounded-full bg-[#ebd3a8]" />
                    <span>White plan</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{variation.keyPlans.white}</p>
                </div>
                <div className="p-3 rounded-lg bg-[#12151a] border border-[#272e39] space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <span className="w-2 h-2 rounded-full bg-[#12151a] border border-[#2a9d8f]" />
                    <span>Black plan</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{variation.keyPlans.black}</p>
                </div>
              </div>
            )}

            <p className="text-xs text-slate-400">
              Tap a move above or use <span className="hidden md:inline">the <kbd className="px-1.5 py-0.5 rounded bg-[#12151a] border border-[#272e39] font-mono text-[11px]">→</kbd> key</span><span className="md:hidden">Next</span> to step through move explanations.
            </p>
          </div>
        ) : currentExplanation ? (
          <div className="space-y-3">
            {/* Active Move Header */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#272e39]">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-base font-bold text-slate-100">
                  {currentExplanation.side === 'white'
                    ? `${currentExplanation.moveNumber}. ${currentExplanation.notation}`
                    : `${currentExplanation.moveNumber}... ${currentExplanation.notation}`}
                </span>
                {renderQualityLabel(currentExplanation.moveQuality)}
              </div>

              {/* Clean Filter Tabs */}
              <div className="flex items-center rounded-md bg-[#12151a] border border-[#272e39] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'best', label: 'Why' },
                    { id: 'mistakes', label: 'Mistakes' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAnalysisTab(tab.id)}
                    className={`px-2 py-0.5 rounded-xs transition-colors cursor-pointer ${
                      analysisTab === tab.id
                        ? 'bg-[#248277] text-white font-medium'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Why Best / Good */}
            {(analysisTab === 'all' || analysisTab === 'best') && (
              <div className="p-3 rounded-lg bg-[#12151a] border-l-2 border-[#2a9d8f] space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-400">
                  Why this move works
                </div>
                <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                  {currentExplanation.whyGoodOrBest || currentExplanation.explanation}
                </p>
              </div>
            )}

            {/* Mistakes & Refutations */}
            {(analysisTab === 'all' || analysisTab === 'mistakes') && (
              <div className="p-3 rounded-lg bg-[#12151a] border-l-2 border-rose-500 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                  Alternatives & Mistakes
                </div>
                <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
                  {currentExplanation.mistakesAndBlunders ||
                    'Passive deviations cede central control and give the opponent an easy initiative.'}
                </p>

                {currentExplanation.badMoveRefutations && currentExplanation.badMoveRefutations.length > 0 && (
                  <div className="pt-2 border-t border-[#212731] space-y-2">
                    {currentExplanation.badMoveRefutations.map((ref, idx) => {
                      const isActive = activeRefutationBadMove === ref.badMove;
                      return (
                        <div
                          key={idx}
                          className={`p-2.5 rounded-md border text-xs space-y-1.5 ${
                            isActive
                              ? 'bg-rose-950/30 border-rose-500/70'
                              : 'bg-[#191d24] border-[#272e39]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-slate-100">{ref.badMove}</span>
                              <span className="text-[10px] uppercase font-semibold text-rose-400">
                                {ref.severity}
                              </span>
                              <span className="font-mono text-[11px] text-slate-400">
                                {ref.evalScore}
                              </span>
                            </div>
                            {onPreviewRefutation && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (isActive) {
                                    onStopRefutation?.();
                                  } else {
                                    onPreviewRefutation(ref, fenBefore);
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                                  isActive
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-[#212731] hover:bg-[#2a313e] text-slate-100'
                                }`}
                              >
                                {isActive ? 'Exit line' : 'Show on board'}
                              </button>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-200 bg-[#12151a] px-2 py-1 rounded">
                            {ref.engineLine}
                          </div>
                          <p className="text-[11px] text-slate-300 leading-relaxed">{ref.whyPunished}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tactical Target */}
            {currentExplanation.tacticalNote && (
              <div className="p-3 rounded-lg bg-[#12151a] border-l-2 border-[#c9a66b] space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  Tactical note
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{currentExplanation.tacticalNote}</p>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
