import React, { useEffect, useState } from 'react';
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
  const effectiveMoves = customMoves || variation.moves;
  const effectiveExplanations = customMoveExplanations || variation.moveExplanations;
  const totalMoves = effectiveExplanations.length;
  const currentExplanation: MoveExplanation | undefined =
    currentMoveIndex >= 0 ? effectiveExplanations[currentMoveIndex] : undefined;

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
        return <span className="text-[11px] font-semibold text-[#629924]">Best move</span>;
      case 'great':
        return <span className="text-[11px] font-semibold text-[#3893e8]">Great move</span>;
      case 'critical':
        return <span className="text-[11px] font-semibold text-[#d5a84c]">Critical</span>;
      default:
        return <span className="text-[11px] font-medium text-[#a3a09a]">Book</span>;
    }
  };

  return (
    <div
      id="move-explanation-panel"
      className="flex flex-col h-full bg-[#262421] rounded border border-[#383530] overflow-hidden"
    >
      {/* Top Header: Variation Title + Mode / Voice Controls */}
      <div className="px-3.5 py-2.5 border-b border-[#383530] bg-[#1d1b18] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#a3a09a]">
            <span className="font-mono font-semibold text-[#eceae6]">{variation.eco}</span>
            <span>·</span>
            <span>{Math.ceil(totalMoves / 2)} moves</span>
          </div>
          <h2 className="text-sm font-semibold text-white truncate" title={variation.name}>
            {variation.name}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            id="toggle-training-mode-btn"
            type="button"
            onClick={onToggleTrainingMode}
            title={trainingMode ? 'Switch to Study Mode' : 'Switch to Interactive Practice Mode'}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors flex items-center gap-1.5 cursor-pointer ${
              trainingMode
                ? 'bg-[#629924] text-white border-[#629924]'
                : 'bg-[#262421] text-[#bababa] border-[#383530] hover:bg-[#302e2c] hover:text-white'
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
            className={`p-1.5 rounded border transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-[#262421] text-[#eceae6] border-[#45413b] hover:bg-[#302e2c]'
                : 'bg-[#262421] text-[#78756f] border-[#383530] hover:text-[#bababa]'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Lichess-Style Two-Column Notation Table */}
      <div className="border-b border-[#383530] bg-[#1d1b18] max-h-44 overflow-y-auto">
        <div className="divide-y divide-[#262421] font-mono text-xs">
          {movePairs.map((pair) => {
            const isWhiteActive = pair.white && pair.white.index === currentMoveIndex;
            const isBlackActive = pair.black && pair.black.index === currentMoveIndex;

            return (
              <div key={pair.moveNumber} className="grid grid-cols-12 items-center">
                <span className="col-span-2 px-2.5 py-1.5 text-[11px] text-[#78756f] bg-[#22201d] border-r border-[#2b2824] select-none">
                  {pair.moveNumber}
                </span>
                {pair.white ? (
                  <button
                    type="button"
                    onClick={() => onSelectMove(pair.white!.index)}
                    className={`col-span-5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                      isWhiteActive
                        ? 'bg-[#3692e7]/25 text-white font-bold'
                        : 'text-[#eceae6] hover:bg-[#302e2c]'
                    }`}
                  >
                    {pair.white.notation}
                  </button>
                ) : (
                  <span className="col-span-5" />
                )}
                {pair.black ? (
                  <button
                    type="button"
                    onClick={() => onSelectMove(pair.black!.index)}
                    className={`col-span-5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                      isBlackActive
                        ? 'bg-[#3692e7]/25 text-white font-bold'
                        : 'text-[#bababa] hover:bg-[#302e2c] hover:text-white'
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

      {/* Lichess-Style Playback Controls Bar */}
      <div className="grid grid-cols-5 border-b border-[#383530] bg-[#262421] divide-x divide-[#383530]">
        <button
          id="nav-first-btn"
          type="button"
          onClick={() => onSelectMove(-1)}
          disabled={currentMoveIndex === -1}
          title="Start position (Home)"
          className="py-2 flex items-center justify-center text-[#bababa] hover:bg-[#302e2c] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronsLeft className="w-4 h-4" />
        </button>
        <button
          id="nav-prev-btn"
          type="button"
          onClick={() => onSelectMove(Math.max(-1, currentMoveIndex - 1))}
          disabled={currentMoveIndex === -1}
          title="Previous move (Left Arrow)"
          className="py-2 flex items-center justify-center text-[#bababa] hover:bg-[#302e2c] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          id="nav-autoplay-btn"
          type="button"
          onClick={onTogglePlay}
          title={isPlaying ? 'Pause (Space)' : 'Auto-play (Space)'}
          className={`py-2 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            isPlaying
              ? 'bg-[#c33]/20 text-[#f87171] hover:bg-[#c33]/30'
              : 'text-[#eceae6] hover:bg-[#302e2c]'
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
          className="py-2 flex items-center justify-center text-[#bababa] hover:bg-[#302e2c] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          id="nav-last-btn"
          type="button"
          onClick={() => onSelectMove(totalMoves - 1)}
          disabled={currentMoveIndex === totalMoves - 1}
          title="Final move (End)"
          className="py-2 flex items-center justify-center text-[#bababa] hover:bg-[#302e2c] hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
        >
          <ChevronsRight className="w-4 h-4" />
        </button>
      </div>

      {/* Off-book Deviation Banner */}
      {userDeviationSan && (
        <div className="px-3.5 py-2 bg-[#2b1a1a] border-b border-[#5c2b2b] text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#fca5a5]">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Off-book: <strong className="font-mono text-white">{userDeviationSan}</strong>
            </span>
          </div>
          {onResetDeviation && (
            <button
              type="button"
              onClick={onResetDeviation}
              className="px-2 py-0.5 rounded bg-[#302e2c] hover:bg-[#3c3934] text-[#eceae6] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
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
              <div className="p-3 rounded bg-[#1d1b18] border border-[#383530] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    {gameHeaderInfo.white} vs {gameHeaderInfo.black}
                  </span>
                  <span className="font-mono text-[#eceae6]">{gameHeaderInfo.result}</span>
                </div>
                <div className="text-[11px] text-[#a3a09a]">
                  {gameHeaderInfo.event} · {gameHeaderInfo.year}
                </div>
                {gameHeaderInfo.synopsis && (
                  <p className="text-xs text-[#bababa] leading-relaxed pt-1 border-t border-[#302e2c]">
                    {gameHeaderInfo.synopsis}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-3 rounded bg-[#1d1b18] border border-[#383530] space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#a3a09a]">
                  Overview
                </div>
                <p className="text-xs sm:text-[13px] text-[#eceae6] leading-relaxed">
                  {variation.overview}
                </p>
              </div>
            )}

            {!gameHeaderInfo && variation.keyPlans && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded bg-[#1d1b18] border border-[#383530] space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span className="w-2 h-2 rounded-full bg-[#eceae6]" />
                    <span>White plan</span>
                  </div>
                  <p className="text-xs text-[#bababa] leading-relaxed">{variation.keyPlans.white}</p>
                </div>
                <div className="p-3 rounded bg-[#1d1b18] border border-[#383530] space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <span className="w-2 h-2 rounded-full bg-[#161512] border border-[#78756f]" />
                    <span>Black plan</span>
                  </div>
                  <p className="text-xs text-[#bababa] leading-relaxed">{variation.keyPlans.black}</p>
                </div>
              </div>
            )}

            <p className="text-xs text-[#a3a09a]">
              Click any move in the notation table above or press <kbd className="px-1.5 py-0.5 rounded bg-[#1d1b18] border border-[#383530] font-mono text-[11px]">→</kbd> to step through move explanations.
            </p>
          </div>
        ) : currentExplanation ? (
          <div className="space-y-3">
            {/* Active Move Header */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#383530]">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-base font-bold text-white">
                  {currentExplanation.side === 'white'
                    ? `${currentExplanation.moveNumber}. ${currentExplanation.notation}`
                    : `${currentExplanation.moveNumber}... ${currentExplanation.notation}`}
                </span>
                {renderQualityLabel(currentExplanation.moveQuality)}
              </div>

              {/* Clean Filter Tabs */}
              <div className="flex items-center rounded bg-[#1d1b18] border border-[#383530] p-0.5 text-[11px]">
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
                        ? 'bg-[#36332f] text-white font-medium'
                        : 'text-[#a3a09a] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Why Best / Good */}
            {(analysisTab === 'all' || analysisTab === 'best') && (
              <div className="p-3 rounded bg-[#1d1b18] border-l-2 border-[#629924] space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#629924]">
                  Why this move works
                </div>
                <p className="text-xs sm:text-[13px] text-[#eceae6] leading-relaxed">
                  {currentExplanation.whyGoodOrBest || currentExplanation.explanation}
                </p>
              </div>
            )}

            {/* Mistakes & Refutations */}
            {(analysisTab === 'all' || analysisTab === 'mistakes') && (
              <div className="p-3 rounded bg-[#1d1b18] border-l-2 border-[#c33] space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#f87171]">
                  Alternatives & Mistakes
                </div>
                <p className="text-xs sm:text-[13px] text-[#bababa] leading-relaxed">
                  {currentExplanation.mistakesAndBlunders ||
                    'Passive deviations cede central control and give the opponent an easy initiative.'}
                </p>

                {currentExplanation.badMoveRefutations && currentExplanation.badMoveRefutations.length > 0 && (
                  <div className="pt-2 border-t border-[#302e2c] space-y-2">
                    {currentExplanation.badMoveRefutations.map((ref, idx) => {
                      const isActive = activeRefutationBadMove === ref.badMove;
                      return (
                        <div
                          key={idx}
                          className={`p-2.5 rounded border text-xs space-y-1.5 ${
                            isActive
                              ? 'bg-[#2b1a1a] border-[#c33]'
                              : 'bg-[#262421] border-[#383530]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-white">{ref.badMove}</span>
                              <span className="text-[10px] uppercase font-semibold text-[#f87171]">
                                {ref.severity}
                              </span>
                              <span className="font-mono text-[11px] text-[#a3a09a]">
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
                                className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                                  isActive
                                    ? 'bg-[#c33] text-white'
                                    : 'bg-[#302e2c] hover:bg-[#3c3934] text-[#eceae6]'
                                }`}
                              >
                                {isActive ? 'Exit line' : 'Show on board'}
                              </button>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-[#eceae6] bg-[#1d1b18] px-2 py-1 rounded">
                            {ref.engineLine}
                          </div>
                          <p className="text-[11px] text-[#bababa] leading-relaxed">{ref.whyPunished}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tactical Target */}
            {currentExplanation.tacticalNote && (
              <div className="p-3 rounded bg-[#1d1b18] border-l-2 border-[#3893e8] space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#3893e8]">
                  Tactical note
                </div>
                <p className="text-xs text-[#bababa] leading-relaxed">{currentExplanation.tacticalNote}</p>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
