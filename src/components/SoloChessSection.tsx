import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Chess, Color, Square } from 'chess.js';
import {
  Users,
  RotateCw,
  Lock,
  Play,
  Flag,
  Handshake,
  Trophy,
  Sparkles,
  Home,
  RotateCcw,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Crown,
  AlertTriangle,
} from 'lucide-react';
import { Chessboard } from './Chessboard';
import { chessAudio } from '../utils/sound';
import {
  analyzePositionStockfish18,
  EngineAnalysisResult,
  explainPlayedMove,
  MoveExplanationItem,
} from '../utils/stockfishService';
import {
  analyzeMovesWithClassification,
  ClassifiedMoveResult,
  MoveClassificationSummary,
  MoveToClassifyInput,
  summarizeClassificationsByColor,
} from '../utils/moveClassifier';
import {
  MoveClassificationBadge,
  MoveClassificationSummaryTable,
} from './MoveClassificationSummaryTable';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type SoloBoardPerspective = 'rotational' | 'steady';

export interface SoloMoveRecord {
  san: string;
  from: Square;
  to: Square;
  color: Color;
  fenBefore: string;
  fenAfter: string;
}

export interface SoloGameOutcome {
  winner: 'player1' | 'player2' | 'draw';
  winningColor: Color | null;
  reason: string;
}

interface SoloChessSectionProps {
  boardTheme: string;
  onGoToAppHome: () => void;
  onReturnToPracticeHome: () => void;
  onGameCompleted?: () => void;
}

const CONFETTI_PIECES = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 37 + 5) % 96}%`,
  delay: `${(i % 7) * 0.14}s`,
  duration: `${1.8 + (i % 5) * 0.35}s`,
  color: ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#a78bfa', '#fb7185'][i % 6],
  size: i % 3 === 0 ? 10 : 7,
}));

export function evaluateSoloGameOver(chess: Chess): SoloGameOutcome | null {
  if (!chess.isGameOver()) return null;

  if (chess.isCheckmate()) {
    // Side whose turn it is has been checkmated; opponent won
    const winningColor: Color = chess.turn() === 'w' ? 'b' : 'w';
    return {
      winner: 'draw', // Caller maps winningColor -> player1/player2
      winningColor,
      reason: 'Checkmate',
    };
  }

  if (chess.isStalemate()) {
    return { winner: 'draw', winningColor: null, reason: 'Stalemate' };
  }
  if (chess.isThreefoldRepetition()) {
    return { winner: 'draw', winningColor: null, reason: 'Threefold Repetition' };
  }
  if (chess.isInsufficientMaterial()) {
    return { winner: 'draw', winningColor: null, reason: 'Insufficient Material' };
  }
  if (chess.isDrawByFiftyMoves()) {
    return { winner: 'draw', winningColor: null, reason: 'Fifty-Move Rule' };
  }
  return { winner: 'draw', winningColor: null, reason: 'Draw' };
}

export const SoloChessSection: React.FC<SoloChessSectionProps> = ({
  boardTheme,
  onGoToAppHome,
  onReturnToPracticeHome,
  onGameCompleted,
}) => {
  // Setup state (preserved across Play Again)
  const [player1NameInput, setPlayer1NameInput] = useState<string>('Player 1');
  const [player2NameInput, setPlayer2NameInput] = useState<string>('Player 2');
  const [player1Color, setPlayer1Color] = useState<Color>('w');
  const [boardPerspective, setBoardPerspective] = useState<SoloBoardPerspective>('rotational');

  // Active phase: setup -> playing -> finished -> analysis
  const [phase, setPhase] = useState<'setup' | 'playing' | 'finished' | 'analysis'>('setup');

  // Game state
  const chessRef = useRef<Chess>(new Chess(START_FEN));
  const [fen, setFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<SoloMoveRecord[]>([]);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [isRotating, setIsRotating] = useState<boolean>(false);
  const rotationTimerRef = useRef<number | null>(null);
  const rotationFinishTimerRef = useRef<number | null>(null);

  // In-game controls state
  const [resignConfirmSide, setResignConfirmSide] = useState<Color | null>(null);
  const [drawOfferBy, setDrawOfferBy] = useState<Color | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<SoloGameOutcome | null>(null);

  // Post-game analysis state (Player 1 and Player 2 analyzed separately)
  const [analysisExplanations, setAnalysisExplanations] = useState<(MoveExplanationItem | null)[]>([]);
  const [analysisFens, setAnalysisFens] = useState<string[]>([START_FEN]);
  const [classifiedMoves, setClassifiedMoves] = useState<ClassifiedMoveResult[]>([]);
  const [player1Summary, setPlayer1Summary] = useState<MoveClassificationSummary | null>(null);
  const [player2Summary, setPlayer2Summary] = useState<MoveClassificationSummary | null>(null);
  const [isAnalyzingGame, setIsAnalyzingGame] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<{ completed: number; total: number } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [reviewPlyIndex, setReviewPlyIndex] = useState<number>(0);
  const [reviewPositionEval, setReviewPositionEval] = useState<EngineAnalysisResult | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  const player1Name = player1NameInput.trim() || 'Player 1';
  const player2Name = player2NameInput.trim() || 'Player 2';
  const player2Color: Color = player1Color === 'w' ? 'b' : 'w';

  const getPlayerLabelForColor = useCallback(
    (color: Color) => (color === player1Color ? player1Name : player2Name),
    [player1Color, player1Name, player2Name]
  );

  const currentTurn: Color = useMemo(() => {
    const parts = fen.trim().split(/\s+/);
    return parts[1] === 'b' ? 'b' : 'w';
  }, [fen]);

  const inCheck = useMemo(() => {
    try {
      return new Chess(fen).inCheck();
    } catch {
      return false;
    }
  }, [fen]);

  const clearRotationTimers = useCallback(() => {
    if (rotationTimerRef.current !== null) {
      window.clearTimeout(rotationTimerRef.current);
      rotationTimerRef.current = null;
    }
    if (rotationFinishTimerRef.current !== null) {
      window.clearTimeout(rotationFinishTimerRef.current);
      rotationFinishTimerRef.current = null;
    }
    setIsRotating(false);
  }, []);

  useEffect(() => {
    return () => {
      clearRotationTimers();
      analysisAbortRef.current?.abort();
    };
  }, [clearRotationTimers]);

  // Evaluate position on review ply change during post-game analysis
  useEffect(() => {
    if (phase !== 'analysis' || !analysisFens[reviewPlyIndex]) return;
    let active = true;
    analyzePositionStockfish18(analysisFens[reviewPlyIndex])
      .then((res) => {
        if (active) setReviewPositionEval(res);
      })
      .catch(() => {
        if (active) setReviewPositionEval(null);
      });
    return () => {
      active = false;
    };
  }, [phase, analysisFens, reviewPlyIndex]);

  const finishGame = useCallback(
    (nextOutcome: SoloGameOutcome) => {
      clearRotationTimers();
      setResignConfirmSide(null);
      setDrawOfferBy(null);
      setOutcome(nextOutcome);
      setPhase('finished');
      chessAudio.playSuccess();
      onGameCompleted?.();
    },
    [clearRotationTimers, onGameCompleted]
  );

  const handleStartGame = () => {
    clearRotationTimers();
    analysisAbortRef.current?.abort();
    chessRef.current = new Chess(START_FEN);
    setFen(START_FEN);
    setMoves([]);
    // White always moves first:
    // - Rotational mode starts facing White (flipped = false)
    // - Steady mode stays fixed to Player 1's perspective (or White if Player 1 is White)
    setFlipped(boardPerspective === 'steady' ? player1Color === 'b' : false);
    setResignConfirmSide(null);
    setDrawOfferBy(null);
    setStatusNotice(null);
    setOutcome(null);
    setPhase('playing');
    chessAudio.playMove();
  };

  const handleMoveAttempt = useCallback(
    (from: string, to: string, san: string) => {
      if (phase !== 'playing' || isRotating || outcome) return;

      const chess = chessRef.current;
      const fenBefore = chess.fen();
      const moverColor = chess.turn();

      let applied = null;
      try {
        applied = chess.move(san);
      } catch {
        try {
          applied = chess.move({ from, to, promotion: 'q' });
        } catch {
          return;
        }
      }
      if (!applied) return;

      const fenAfter = chess.fen();
      const record: SoloMoveRecord = {
        san: applied.san,
        from: applied.from as Square,
        to: applied.to as Square,
        color: moverColor,
        fenBefore,
        fenAfter,
      };

      setMoves((prev) => [...prev, record]);
      setFen(fenAfter);
      setDrawOfferBy(null);
      setResignConfirmSide(null);
      setStatusNotice(null);

      // Check standard game termination rules (Checkmate, Stalemate, 3-fold, 50-move, Insufficient)
      const terminal = evaluateSoloGameOver(chess);
      if (terminal) {
        if (terminal.winningColor) {
          finishGame({
            winner: terminal.winningColor === player1Color ? 'player1' : 'player2',
            winningColor: terminal.winningColor,
            reason: terminal.reason,
          });
        } else {
          finishGame(terminal);
        }
        return;
      }

      if (chess.inCheck()) {
        chessAudio.playCheck();
      }

      // Option A: Rotational Board -> smoothly rotate 180deg after completed legal move
      if (boardPerspective === 'rotational') {
        const nextFlipped = chess.turn() === 'b';
        clearRotationTimers();
        rotationTimerRef.current = window.setTimeout(() => {
          setIsRotating(true);
          rotationFinishTimerRef.current = window.setTimeout(() => {
            setFlipped(nextFlipped);
            setIsRotating(false);
          }, 380);
        }, 160);
      }
    },
    [phase, isRotating, outcome, player1Color, boardPerspective, finishGame, clearRotationTimers]
  );

  const handleConfirmResign = () => {
    if (!resignConfirmSide) return;
    const winningColor: Color = resignConfirmSide === 'w' ? 'b' : 'w';
    finishGame({
      winner: winningColor === player1Color ? 'player1' : 'player2',
      winningColor,
      reason: `${getPlayerLabelForColor(resignConfirmSide)} resigned`,
    });
  };

  const handleOfferDraw = () => {
    if (phase !== 'playing' || drawOfferBy) return;
    setResignConfirmSide(null);
    setDrawOfferBy(currentTurn);
    setStatusNotice(null);
  };

  const handleAcceptDraw = () => {
    if (!drawOfferBy) return;
    finishGame({
      winner: 'draw',
      winningColor: null,
      reason: 'Draw by Agreement',
    });
  };

  const handleDeclineDraw = () => {
    if (!drawOfferBy) return;
    const decliner = getPlayerLabelForColor(drawOfferBy === 'w' ? 'b' : 'w');
    setDrawOfferBy(null);
    setStatusNotice(`${decliner} declined the draw offer. Play continues.`);
  };

  const handleOpenAnalysis = async () => {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    const fens = [START_FEN, ...moves.map((m) => m.fenAfter)];
    const explanations = moves.map((m) => explainPlayedMove(m.fenBefore, m.san));
    const classifyInputs: MoveToClassifyInput[] = moves.map((m, idx) => ({
      ply: idx + 1,
      moveNumber: Math.floor(idx / 2) + 1,
      color: m.color,
      san: m.san,
      from: m.from,
      to: m.to,
      fenBefore: m.fenBefore,
      fenAfter: m.fenAfter,
      isUserMove: true,
    }));

    setAnalysisFens(fens);
    setAnalysisExplanations(explanations);
    setClassifiedMoves([]);
    setPlayer1Summary(null);
    setPlayer2Summary(null);
    setAnalysisError(null);
    setReviewPlyIndex(0);
    setReviewPositionEval(null);
    setIsAnalyzingGame(true);
    setAnalysisProgress({ completed: 0, total: classifyInputs.length });
    setPhase('analysis');

    try {
      const report = await analyzeMovesWithClassification(classifyInputs, {
        signal: controller.signal,
        onProgress: (completed, total) => {
          if (!controller.signal.aborted) {
            setAnalysisProgress({ completed, total });
          }
        },
      });
      if (!controller.signal.aborted) {
        setClassifiedMoves(report.moves);
        setPlayer1Summary(summarizeClassificationsByColor(report.moves, player1Color));
        setPlayer2Summary(summarizeClassificationsByColor(report.moves, player2Color));
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setAnalysisError(
          err instanceof Error ? err.message : 'Could not complete engine move analysis.'
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsAnalyzingGame(false);
      }
    }
  };

  const handlePlayAgain = () => {
    clearRotationTimers();
    analysisAbortRef.current?.abort();
    setOutcome(null);
    setPhase('setup');
  };

  // =========================================================================
  // PHASE 1: PLAYER SETUP SCREEN
  // =========================================================================
  if (phase === 'setup') {
    return (
      <div
        id="solo-chess-setup"
        className="mx-auto w-full max-w-2xl space-y-5 py-2 animate-fadeIn"
      >
        <div className="text-center space-y-1.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-rose-500/15 text-rose-300 border border-rose-500/30">
            <Users className="w-3.5 h-3.5" />
            Local Two-Player Mode
          </span>
          <h3 className="text-xl sm:text-2xl font-black text-zinc-100">Solo Chess Setup</h3>
          <p className="text-xs text-zinc-400">
            Play over-the-board with a friend on the same device. Choose player colours and board perspective.
          </p>
        </div>

        {/* Player Configuration Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {/* Player 1 */}
          <div className="rounded-xl border border-amber-500/35 bg-[#141722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                Player 1
              </span>
              <span className="rounded-full px-2 py-0.5 text-[10px] font-bold border border-zinc-700 bg-zinc-900 text-zinc-200">
                {player1Color === 'w' ? '♔ White' : '♚ Black'}
              </span>
            </div>

            <input
              id="solo-player1-name"
              type="text"
              value={player1NameInput}
              onChange={(e) => setPlayer1NameInput(e.target.value)}
              maxLength={28}
              placeholder="Player 1"
              className="w-full rounded-lg border border-zinc-700 bg-black/40 px-3 py-2 text-sm font-semibold text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
            />

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-zinc-400">Choose Colour:</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="solo-p1-white"
                  type="button"
                  onClick={() => setPlayer1Color('w')}
                  className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                    player1Color === 'w'
                      ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-md'
                      : 'bg-zinc-900/80 text-zinc-300 border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  ♔ White
                </button>
                <button
                  id="solo-p1-black"
                  type="button"
                  onClick={() => setPlayer1Color('b')}
                  className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                    player1Color === 'b'
                      ? 'bg-amber-400 text-zinc-950 border-amber-300 shadow-md'
                      : 'bg-zinc-900/80 text-zinc-300 border-zinc-700 hover:border-zinc-500'
                  }`}
                >
                  ♚ Black
                </button>
              </div>
            </div>
          </div>

          {/* Player 2 (automatically opposite colour) */}
          <div className="rounded-xl border border-cyan-500/35 bg-[#141722] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-cyan-300">
                Player 2
              </span>
              <span className="rounded-full px-2 py-0.5 text-[10px] font-bold border border-cyan-500/40 bg-cyan-500/15 text-cyan-200">
                {player2Color === 'w' ? '♔ White' : '♚ Black'}
              </span>
            </div>

            <input
              id="solo-player2-name"
              type="text"
              value={player2NameInput}
              onChange={(e) => setPlayer2NameInput(e.target.value)}
              maxLength={28}
              placeholder="Player 2"
              className="w-full rounded-lg border border-zinc-700 bg-black/40 px-3 py-2 text-sm font-semibold text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
            />

            <div className="rounded-lg border border-zinc-800 bg-black/25 p-2.5 text-xs text-zinc-300">
              <div className="font-bold text-zinc-200">
                Assigned Colour: {player2Color === 'w' ? 'White (Moves First)' : 'Black (Moves Second)'}
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Automatically receives the opposite colour from Player 1.
              </p>
            </div>
          </div>
        </div>

        {/* Board Perspective Selector */}
        <div className="rounded-xl border border-zinc-800 bg-[#141722] p-4 space-y-3">
          <div className="text-xs font-black uppercase tracking-wider text-zinc-300">
            Board Perspective Mode
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              id="solo-mode-rotational"
              type="button"
              onClick={() => setBoardPerspective('rotational')}
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                boardPerspective === 'rotational'
                  ? 'border-amber-400/80 bg-amber-500/15 ring-1 ring-amber-400/40'
                  : 'border-zinc-800 bg-black/25 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-black text-amber-300">
                  <RotateCw className="w-4 h-4" />
                  <span>Rotational Board</span>
                </div>
                {boardPerspective === 'rotational' && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                    Selected
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                Automatically rotates 180° after every completed move so the board always faces the active player.
              </p>
            </button>

            <button
              id="solo-mode-steady"
              type="button"
              onClick={() => setBoardPerspective('steady')}
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                boardPerspective === 'steady'
                  ? 'border-cyan-400/80 bg-cyan-500/15 ring-1 ring-cyan-400/40'
                  : 'border-zinc-800 bg-black/25 hover:border-zinc-600'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-black text-cyan-300">
                  <Lock className="w-4 h-4" />
                  <span>Steady Board</span>
                </div>
                {boardPerspective === 'steady' && (
                  <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                    Selected
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                Fixed board orientation throughout the game. No automatic rotation between moves.
              </p>
            </button>
          </div>
        </div>

        {/* Start Game Button */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <button
            id="btn-solo-start-game"
            type="button"
            onClick={handleStartGame}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 px-8 py-3 text-sm font-black text-zinc-950 shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Game</span>
          </button>
          <button
            type="button"
            onClick={onReturnToPracticeHome}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-5 py-3 text-xs font-bold text-zinc-300 transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Practice Home</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // PHASE 4: POST-GAME ANALYSIS (PLAYER 1 & PLAYER 2 SEPARATELY)
  // =========================================================================
  if (phase === 'analysis') {
    const activeClassified = reviewPlyIndex > 0 ? classifiedMoves[reviewPlyIndex - 1] : null;
    const activeExplanation = reviewPlyIndex > 0 ? analysisExplanations[reviewPlyIndex - 1] : null;
    const activeMove = reviewPlyIndex > 0 ? moves[reviewPlyIndex - 1] : null;

    return (
      <section
        id="solo-chess-analysis"
        aria-label="Solo Chess Post-Game Analysis"
        className="mx-auto flex w-full max-w-4xl flex-col gap-5 animate-fadeIn"
      >
        <header className="rounded-xl border border-amber-500/35 bg-[#141722] p-4 text-center space-y-1">
          <div className="flex items-center justify-center gap-2 text-amber-300">
            <BarChart3 className="w-5 h-5" />
            <h3 className="text-lg font-black text-zinc-100">Solo Chess Game Analysis</h3>
          </div>
          <p className="text-xs text-zinc-400">
            {player1Name} ({player1Color === 'w' ? 'White' : 'Black'}) vs {player2Name} ({player2Color === 'w' ? 'White' : 'Black'}) · {moves.length} half-moves
            {outcome ? ` · ${outcome.reason}` : ''}
          </p>
        </header>

        {/* Separate Performance Summary Tables for Player 1 & Player 2 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <MoveClassificationSummaryTable
            summary={player1Summary}
            isLoading={isAnalyzingGame}
            progress={analysisProgress}
            error={analysisError}
            compact
            title={`${player1Name} (${player1Color === 'w' ? 'White' : 'Black'})`}
            subtitle="Player 1 move classifications only"
          />
          <MoveClassificationSummaryTable
            summary={player2Summary}
            isLoading={isAnalyzingGame}
            progress={analysisProgress}
            error={analysisError}
            compact
            title={`${player2Name} (${player2Color === 'w' ? 'White' : 'Black'})`}
            subtitle="Player 2 move classifications only"
          />
        </div>

        {/* Review Board */}
        <div className="mx-auto w-full max-w-[460px]">
          <Chessboard
            fen={analysisFens[reviewPlyIndex] || START_FEN}
            flipped={false}
            theme={boardTheme}
            lastMove={activeMove ? { from: activeMove.from, to: activeMove.to } : null}
            interactive={false}
          />
        </div>

        {/* Step Controls */}
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={reviewPlyIndex === 0}
            onClick={() => setReviewPlyIndex((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            Previous
          </button>
          <span className="font-mono text-xs font-bold text-zinc-300">
            Move {reviewPlyIndex} / {moves.length}
          </span>
          <button
            type="button"
            disabled={reviewPlyIndex >= moves.length}
            onClick={() => setReviewPlyIndex((i) => Math.min(moves.length, i + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Active Move Explanation Card */}
        <div className="rounded-xl border border-zinc-800 bg-[#141720] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-black text-zinc-100">
                {reviewPlyIndex === 0
                  ? 'Starting Position'
                  : `${Math.floor((reviewPlyIndex - 1) / 2) + 1}${
                      (reviewPlyIndex - 1) % 2 === 1 ? '...' : '.'
                    } ${activeMove?.san || ''}`}
              </span>
              {activeMove && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  {getPlayerLabelForColor(activeMove.color)} ({activeMove.color === 'w' ? 'White' : 'Black'})
                </span>
              )}
              {activeClassified && (
                <MoveClassificationBadge classification={activeClassified.classification} />
              )}
            </div>
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-right">
              <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-300">Eval</div>
              <div className="font-mono text-sm font-black text-cyan-200">
                {reviewPositionEval?.evalScore ?? activeClassified?.evalAfterLabel ?? '--'}
              </div>
            </div>
          </div>

          {activeExplanation ? (
            <div className="space-y-1.5 text-xs">
              <div className="font-bold text-amber-300">{activeExplanation.tacticalConcept}</div>
              <p className="text-zinc-200 leading-relaxed">{activeExplanation.explanation}</p>
              <p className="text-cyan-200/80">Idea: {activeExplanation.threatOrIdea}</p>
              {activeClassified?.bestMoveSan && activeClassified.bestMoveSan !== activeMove?.san && (
                <p className="font-mono text-[11px] text-cyan-300">
                  Engine Best Move: {activeClassified.bestMoveSan}
                </p>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-400">
              Use Previous / Next or click any move below to inspect move-by-move explanations.
            </p>
          )}
        </div>

        {/* Full Move-by-Move List */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Move-by-Move Breakdown
          </h4>
          {moves.length === 0 ? (
            <p className="rounded-lg border border-zinc-800 bg-[#11141c] p-3 text-xs text-zinc-400">
              No moves were played in this game.
            </p>
          ) : (
            <div className="space-y-2">
              {moves.map((m, idx) => {
                const expl = analysisExplanations[idx];
                const classified = classifiedMoves[idx];
                const isP1 = m.color === player1Color;
                const isActive = reviewPlyIndex === idx + 1;
                return (
                  <button
                    key={`${m.san}-${idx}`}
                    type="button"
                    onClick={() => setReviewPlyIndex(idx + 1)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-cyan-400/70 bg-cyan-950/35'
                        : 'border-zinc-800 bg-[#11141c] hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          {Math.floor(idx / 2) + 1}
                          {idx % 2 === 1 ? '...' : '.'} {m.san}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold border ${
                            isP1
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                          }`}
                        >
                          {getPlayerLabelForColor(m.color)}
                        </span>
                        {classified && (
                          <MoveClassificationBadge
                            classification={classified.classification}
                            compact
                          />
                        )}
                        {expl && (
                          <span className="text-[10px] font-semibold text-zinc-400">
                            {expl.tacticalConcept}
                          </span>
                        )}
                      </div>
                      {classified && (
                        <span className="font-mono text-[11px] font-bold text-zinc-400">
                          {classified.evalAfterLabel}
                        </span>
                      )}
                    </div>
                    {expl && (
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">{expl.explanation}</p>
                    )}
                    {expl && (
                      <p className="mt-1 text-[11px] text-zinc-500">Idea: {expl.threatOrIdea}</p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Navigation */}
        <div className="flex flex-col sm:flex-row justify-center gap-2 border-t border-zinc-800 pt-4">
          <button
            type="button"
            onClick={handlePlayAgain}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-300 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            PLAY AGAIN
          </button>
          <button
            type="button"
            onClick={onGoToAppHome}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-600 bg-zinc-800 px-5 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-700 cursor-pointer"
          >
            <Home className="h-4 w-4" />
            GO TO HOME
          </button>
        </div>
      </section>
    );
  }

  // =========================================================================
  // PHASE 2 & 3: ACTIVE GAME BOARD + CELEBRATION OVERLAY
  // =========================================================================
  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const topPlayerName = getPlayerLabelForColor(topColor);
  const bottomPlayerName = getPlayerLabelForColor(bottomColor);
  const activePlayerName = getPlayerLabelForColor(currentTurn);
  const lastMove = moves.length > 0 ? { from: moves[moves.length - 1].from, to: moves[moves.length - 1].to } : null;

  const winnerDisplayName =
    outcome?.winner === 'player1'
      ? player1Name
      : outcome?.winner === 'player2'
      ? player2Name
      : null;

  return (
    <div id="solo-chess-game" className="relative mx-auto flex w-full max-w-2xl flex-col items-center gap-3 animate-fadeIn">
      {/* Top Status Strip */}
      <div className="w-full max-w-[520px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#141722] px-3.5 py-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-bold text-zinc-100">
            Turn: <span className="text-amber-300">{activePlayerName}</span> ({currentTurn === 'w' ? 'White' : 'Black'})
          </span>
          {inCheck && phase === 'playing' && (
            <span className="rounded bg-rose-500/20 border border-rose-500/50 px-1.5 py-0.5 text-[10px] font-black text-rose-300 uppercase">
              Check!
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
          {boardPerspective === 'rotational' ? (
            <>
              <RotateCw className="w-3 h-3 text-amber-400" />
              <span>Rotational Board</span>
            </>
          ) : (
            <>
              <Lock className="w-3 h-3 text-cyan-400" />
              <span>Steady Board</span>
            </>
          )}
        </span>
      </div>

      {/* Top Player Bar */}
      <div
        className={`w-full max-w-[520px] flex items-center justify-between rounded-xl border px-3.5 py-2 transition-colors ${
          currentTurn === topColor && phase === 'playing'
            ? 'border-amber-400/70 bg-amber-500/10'
            : 'border-zinc-800 bg-[#141620]'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-base">{topColor === 'w' ? '♔' : '♚'}</span>
          <span className="text-xs sm:text-sm font-bold text-zinc-100">{topPlayerName}</span>
          <span className="text-[11px] text-zinc-400">({topColor === 'w' ? 'White' : 'Black'})</span>
        </div>
        {currentTurn === topColor && phase === 'playing' && (
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-zinc-950 uppercase">
            Your Move
          </span>
        )}
      </div>

      {/* Board with Smooth 180-Degree Rotation Animation */}
      <div
        className="w-full max-w-[520px]"
        style={{
          transition: isRotating ? 'transform 380ms cubic-bezier(0.4, 0, 0.2, 1)' : 'none',
          transform: isRotating ? 'rotate(180deg)' : 'rotate(0deg)',
          willChange: 'transform',
        }}
      >
        <Chessboard
          fen={fen}
          flipped={flipped}
          theme={boardTheme}
          lastMove={lastMove}
          interactive={phase === 'playing' && !isRotating && !resignConfirmSide && !drawOfferBy}
          onMoveAttempt={(from, to, san) => handleMoveAttempt(from, to, san)}
        />
      </div>

      {/* Bottom Player Bar */}
      <div
        className={`w-full max-w-[520px] flex items-center justify-between rounded-xl border px-3.5 py-2 transition-colors ${
          currentTurn === bottomColor && phase === 'playing'
            ? 'border-amber-400/70 bg-amber-500/10'
            : 'border-zinc-800 bg-[#141620]'
        }`}
      >
        <div className="flex items-center gap-2">
          <span className="text-base">{bottomColor === 'w' ? '♔' : '♚'}</span>
          <span className="text-xs sm:text-sm font-bold text-zinc-100">{bottomPlayerName}</span>
          <span className="text-[11px] text-zinc-400">({bottomColor === 'w' ? 'White' : 'Black'})</span>
        </div>
        {currentTurn === bottomColor && phase === 'playing' && (
          <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-zinc-950 uppercase">
            Your Move
          </span>
        )}
      </div>

      {/* Draw Offer Banner (Opponent Accept / Decline) */}
      {drawOfferBy && phase === 'playing' && (
        <div
          role="dialog"
          aria-label="Draw offer"
          className="w-full max-w-[520px] rounded-xl border border-amber-400/50 bg-amber-950/50 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs"
        >
          <div className="text-amber-100 font-semibold text-center sm:text-left">
            <span className="font-black text-amber-300">{getPlayerLabelForColor(drawOfferBy)}</span> offers a draw.{' '}
            <span className="font-bold">{getPlayerLabelForColor(drawOfferBy === 'w' ? 'b' : 'w')}</span>, do you accept?
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-solo-accept-draw"
              type="button"
              onClick={handleAcceptDraw}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-xs font-black text-zinc-950 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Accept Draw
            </button>
            <button
              id="btn-solo-decline-draw"
              type="button"
              onClick={handleDeclineDraw}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-600 bg-zinc-800 hover:bg-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Decline Draw
            </button>
          </div>
        </div>
      )}

      {/* Status Notice (e.g. Draw Declined) */}
      {statusNotice && phase === 'playing' && (
        <div className="w-full max-w-[520px] rounded-lg border border-zinc-700 bg-zinc-900/90 px-3 py-2 text-center text-xs text-zinc-300">
          {statusNotice}
        </div>
      )}

      {/* In-Game Controls: Offer Draw & Resign */}
      {phase === 'playing' && (
        <div className="w-full max-w-[520px] grid grid-cols-2 gap-2.5 pt-1">
          <button
            id="btn-solo-offer-draw"
            type="button"
            disabled={Boolean(drawOfferBy)}
            onClick={handleOfferDraw}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 disabled:opacity-40 py-2.5 px-3 text-xs font-bold text-amber-200 transition-colors cursor-pointer"
          >
            <Handshake className="w-4 h-4" />
            <span>Offer Draw</span>
          </button>
          <button
            id="btn-solo-resign"
            type="button"
            onClick={() => {
              setDrawOfferBy(null);
              setResignConfirmSide(currentTurn);
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 py-2.5 px-3 text-xs font-bold text-rose-200 transition-colors cursor-pointer"
          >
            <Flag className="w-4 h-4" />
            <span>Resign ({activePlayerName})</span>
          </button>
        </div>
      )}

      {/* Resign Confirmation Modal */}
      {resignConfirmSide && phase === 'playing' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          onClick={() => setResignConfirmSide(null)}
        >
          <div
            role="dialog"
            aria-label="Confirm Resignation"
            className="w-full max-w-sm rounded-2xl border border-rose-500/40 bg-[#151822] p-5 shadow-2xl space-y-4 animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 text-rose-300">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h4 className="text-base font-black text-zinc-100">Confirm Resignation</h4>
            </div>
            <p className="text-xs leading-relaxed text-zinc-300">
              Are you sure <span className="font-bold text-rose-300">{getPlayerLabelForColor(resignConfirmSide)}</span>{' '}
              ({resignConfirmSide === 'w' ? 'White' : 'Black'}) wants to resign?{' '}
              <span className="font-bold text-emerald-300">
                {getPlayerLabelForColor(resignConfirmSide === 'w' ? 'b' : 'w')}
              </span>{' '}
              will win the game.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResignConfirmSide(null)}
                className="rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-3.5 py-2 text-xs font-bold text-zinc-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="btn-solo-confirm-resign"
                type="button"
                onClick={handleConfirmResign}
                className="rounded-lg bg-rose-500 hover:bg-rose-400 px-4 py-2 text-xs font-black text-white cursor-pointer"
              >
                Confirm Resign
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Completion Congratulatory Celebration Overlay */}
      {phase === 'finished' && outcome && (
        <div
          id="solo-celebration-overlay"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4 overflow-hidden"
        >
          {/* Lightweight CSS Confetti Particles */}
          <style>{`
            @keyframes soloConfettiFall {
              0% { transform: translateY(-10vh) rotate(0deg); opacity: 1; }
              85% { opacity: 1; }
              100% { transform: translateY(105vh) rotate(540deg); opacity: 0; }
            }
          `}</style>
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
            {CONFETTI_PIECES.map((p) => (
              <span
                key={p.id}
                style={{
                  position: 'absolute',
                  top: '-16px',
                  left: p.left,
                  width: `${p.size}px`,
                  height: `${p.size * 1.4}px`,
                  backgroundColor: p.color,
                  borderRadius: '2px',
                  animation: `soloConfettiFall ${p.duration} ease-in ${p.delay} 2 forwards`,
                }}
              />
            ))}
          </div>

          <div className="relative z-10 w-full max-w-md rounded-2xl border border-amber-400/50 bg-gradient-to-b from-[#1a1d2b] to-[#11131c] p-6 text-center shadow-2xl space-y-5 animate-fadeIn">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/15 text-amber-300 shadow-lg shadow-amber-500/20">
              {outcome.winner === 'draw' ? (
                <Handshake className="w-8 h-8 text-cyan-300" />
              ) : (
                <Trophy className="w-8 h-8 text-amber-300" />
              )}
            </div>

            {outcome.winner === 'draw' ? (
              <div className="space-y-1.5">
                <p className="text-sm font-bold uppercase tracking-widest text-cyan-300">
                  Well Played!
                </p>
                <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  THE GAME IS A DRAW!
                </h3>
                <p className="text-xs font-semibold text-zinc-400">{outcome.reason}</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="text-sm font-bold text-amber-300">
                  Congratulations, <span className="text-white underline decoration-amber-400">{winnerDisplayName}</span>!
                </p>
                <h3 className="text-2xl sm:text-3xl font-black bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent">
                  YOU WIN!
                </h3>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-0.5 text-xs font-bold text-amber-200">
                    <Crown className="w-3.5 h-3.5" />
                    {outcome.winningColor === 'w' ? 'White Wins' : 'Black Wins'}
                  </span>
                  <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-xs font-semibold text-zinc-300">
                    {outcome.reason}
                  </span>
                </div>
              </div>
            )}

            {/* Three Post-Game Options */}
            <div className="grid grid-cols-1 gap-2.5 pt-2">
              <button
                id="btn-solo-postgame-analysis"
                type="button"
                onClick={handleOpenAnalysis}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 px-4 py-3 text-sm font-black text-zinc-950 shadow-lg cursor-pointer transition-all"
              >
                <Sparkles className="w-4 h-4" />
                <span>ANALYSIS</span>
              </button>
              <button
                id="btn-solo-postgame-play-again"
                type="button"
                onClick={handlePlayAgain}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-3 text-sm font-black text-zinc-950 shadow cursor-pointer transition-all"
              >
                <RotateCcw className="w-4 h-4" />
                <span>PLAY AGAIN</span>
              </button>
              <button
                id="btn-solo-postgame-home"
                type="button"
                onClick={onGoToAppHome}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-4 py-2.5 text-xs font-bold text-zinc-100 cursor-pointer transition-colors"
              >
                <Home className="w-4 h-4" />
                <span>GO TO HOME</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
