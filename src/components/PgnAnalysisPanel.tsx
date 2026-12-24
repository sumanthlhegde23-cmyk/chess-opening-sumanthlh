import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Chess, Square } from 'chess.js';
import {
  FileText,
  Upload,
  Play,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Sparkles,
  AlertCircle,
  Loader2,
  Trophy,
  BookOpen,
  Target,
  RotateCcw,
  Home,
  FlipVertical2,
  Eye,
  FastForward,
  Undo2,
  Award,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { ParsedPgnGame, parsePgnGame } from '../utils/pgnParser';
import {
  analyzeMovesWithClassification,
  CLASSIFICATION_META,
  ClassifiedMoveResult,
  MoveClassification,
  MoveToClassifyInput,
} from '../utils/moveClassifier';
import {
  buildFullGameAnalysisReport,
  FullGameAnalysisReport,
} from '../utils/gameAnalysisReport';
import {
  ANALYSIS_MODE_PROFILES,
  AnalysisMode,
  analyzePositionStockfish18,
  getStockfishCapabilities,
} from '../utils/stockfishService';
import {
  MoveClassificationBadge,
  MoveClassificationIcon,
  MoveClassificationSummaryTable,
} from './MoveClassificationSummaryTable';
import { Chessboard } from './Chessboard';

export interface PgnBoardSyncPayload {
  fen: string;
  lastMove: { from: string; to: string } | null;
  classification: MoveClassification | null;
  suggestedArrow: { from: string; to: string } | null;
}

interface PgnAnalysisPanelProps {
  boardTheme?: string;
  onGoBackHome?: () => void;
  onSyncBoard?: (payload: PgnBoardSyncPayload) => void;
  initialPgn?: string | null;
  autoAnalyzeKey?: number;
}

type PgnTutorStage = 'upload' | 'overview' | 'board' | 'summary';

interface PvDemoStep {
  san: string;
  from: string;
  to: string;
  fenAfter: string;
}

interface PvDemoState {
  basePly: number;
  steps: PvDemoStep[];
  stepIndex: number; // 0-based index into steps
}

/**
 * Convert White-perspective centipawn evaluation (or mate string) into White's
 * percentage height on the vertical evaluation bar (0 = Black winning/mate, 100 = White winning/mate).
 */
export function computeEvalBarWhitePercent(evalCp: number, evalLabel?: string): number {
  const label = (evalLabel || '').trim();
  if (label.startsWith('#') || label.startsWith('+M') || label.startsWith('M')) {
    return label.includes('-') ? 0 : 100;
  }
  if (label.startsWith('-#') || label.startsWith('-M')) {
    return 0;
  }
  if (evalCp >= 9000) return 100;
  if (evalCp <= -9000) return 0;

  const clamped = Math.max(-1000, Math.min(1000, evalCp));
  const sigmoid = 1 / (1 + Math.exp(-0.00368208 * clamped));
  return Math.max(4, Math.min(96, Math.round(sigmoid * 100)));
}

/**
 * Format evaluation cleanly for display on the evaluation bar and timeline table:
 * e.g. "+1.5", "-2.3", "0.0", "M3", "-M5".
 */
export function formatEvalDisplay(evalCp: number, evalLabel?: string): string {
  const raw = (evalLabel || '').trim();
  if (raw) {
    if (raw.startsWith('#')) return `M${raw.slice(1)}`;
    if (raw.startsWith('-#')) return `-M${raw.slice(2)}`;
    if (/^[+-]?M\d+$/i.test(raw)) return raw.replace(/^\+/, '');
  }
  if (Math.abs(evalCp) >= 9000) {
    return evalCp > 0 ? 'M1' : '-M1';
  }
  const pawns = evalCp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Build a validated sequence of legal PV demonstration steps starting from fenBefore.
 */
function buildLegalPvSteps(
  fenBefore: string,
  bestMoveFrom: string | null,
  bestMoveTo: string | null,
  pvSans: string[]
): PvDemoStep[] {
  const steps: PvDemoStep[] = [];
  let chess: Chess;
  try {
    chess = new Chess(fenBefore);
  } catch {
    return steps;
  }

  // First try applying pvSans if provided
  if (pvSans.length > 0) {
    for (const san of pvSans.slice(0, 6)) {
      try {
        const applied = chess.move(san);
        if (!applied) break;
        steps.push({
          san: applied.san,
          from: applied.from,
          to: applied.to,
          fenAfter: chess.fen(),
        });
      } catch {
        break;
      }
    }
  }

  // Fallback to bestMoveFrom -> bestMoveTo if PV was empty or didn't parse
  if (steps.length === 0 && bestMoveFrom && bestMoveTo) {
    try {
      const fresh = new Chess(fenBefore);
      const applied = fresh.move({
        from: bestMoveFrom as Square,
        to: bestMoveTo as Square,
        promotion: 'q',
      });
      if (applied) {
        steps.push({
          san: applied.san,
          from: applied.from,
          to: applied.to,
          fenAfter: fresh.fen(),
        });
      }
    } catch {
      // ignore invalid move
    }
  }

  return steps;
}

const VerticalEvalBar: React.FC<{
  evalCp: number;
  evalLabel?: string;
  compact?: boolean;
  className?: string;
}> = ({ evalCp, evalLabel, compact = false, className = '' }) => {
  const whitePct = computeEvalBarWhitePercent(evalCp, evalLabel);
  const blackPct = 100 - whitePct;
  const formatted = formatEvalDisplay(evalCp, evalLabel);
  const whiteAdvantage = whitePct >= 50;

  return (
    <div
      aria-label={`Engine evaluation ${formatted}`}
      className={`relative flex flex-col overflow-hidden rounded-lg border border-zinc-700/90 bg-zinc-900 shadow-inner select-none ${
        compact ? 'w-7 sm:w-8' : 'w-9 sm:w-10'
      } ${className}`}
    >
      {/* Black Section (Top) */}
      <div
        className="w-full bg-zinc-900 transition-[height] duration-300 ease-out flex items-start justify-center pt-1.5"
        style={{ height: `${blackPct}%` }}
      >
        {!whiteAdvantage && (
          <span className="text-[10px] font-black leading-none text-zinc-100 tracking-tight">
            {formatted}
          </span>
        )}
      </div>

      {/* White Section (Bottom) */}
      <div
        className="w-full bg-zinc-100 transition-[height] duration-300 ease-out flex items-end justify-center pb-1.5"
        style={{ height: `${whitePct}%` }}
      >
        {whiteAdvantage && (
          <span className="text-[10px] font-black leading-none text-zinc-950 tracking-tight">
            {formatted}
          </span>
        )}
      </div>

      {/* Center 0.0 reference tick */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 top-1/2 h-[1px] bg-amber-400/50"
      />
    </div>
  );
};

export const PgnAnalysisPanel: React.FC<PgnAnalysisPanelProps> = ({
  boardTheme = 'emerald',
  onGoBackHome,
  onSyncBoard,
  initialPgn,
  autoAnalyzeKey,
}) => {
  const [stage, setStage] = useState<PgnTutorStage>('upload');
  const [pgnText, setPgnText] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [importedGame, setImportedGame] = useState<ParsedPgnGame | null>(null);
  const [report, setReport] = useState<FullGameAnalysisReport | null>(null);

  const [currentPly, setCurrentPly] = useState<number>(0);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('deep');
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    currentDepth?: number;
  } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Best-move / PV visual demonstration state (never mutates actual game moves)
  const [pvDemo, setPvDemo] = useState<PvDemoState | null>(null);
  const [isLoadingPv, setIsLoadingPv] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastAutoAnalyzeKeyRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Optional parent board sync (kept for backwards compatibility)
  useEffect(() => {
    if (!onSyncBoard || !importedGame) return;
    const fen = importedGame.fens[currentPly] || importedGame.initialFen;
    const move = currentPly > 0 ? importedGame.moves[currentPly - 1] : null;
    const classified: ClassifiedMoveResult | null =
      report && currentPly > 0 ? report.moves[currentPly - 1] ?? null : null;

    const suggestedArrow =
      classified?.coachFeedback.showBestMoveArrow &&
      classified.bestMoveFrom &&
      classified.bestMoveTo
        ? { from: classified.bestMoveFrom, to: classified.bestMoveTo }
        : null;

    onSyncBoard({
      fen,
      lastMove: move ? { from: move.from, to: move.to } : null,
      classification: classified?.classification ?? null,
      suggestedArrow,
    });
  }, [importedGame, currentPly, report, onSyncBoard]);

  // Clear PV demo whenever ply or stage changes
  useEffect(() => {
    setPvDemo(null);
    setIsLoadingPv(false);
  }, [currentPly, stage]);

  const maxPly = importedGame ? importedGame.moves.length : 0;

  const goToPly = useCallback(
    (ply: number) => {
      setCurrentPly(Math.max(0, Math.min(maxPly, ply)));
    },
    [maxPly]
  );

  // Desktop Left/Right Arrow Keyboard Navigation on Screen 2 (Interactive Analysis Board)
  useEffect(() => {
    if (stage !== 'board' || !importedGame) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPly((p) => Math.min(maxPly, p + 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stage, importedGame, maxPly]);

  // Reset all temporary PGN analysis state safely (does not touch saved user data)
  const resetTemporarySession = useCallback(() => {
    abortRef.current?.abort();
    setPgnText('');
    setParseError(null);
    setAnalysisError(null);
    setImportedGame(null);
    setReport(null);
    setCurrentPly(0);
    setIsFlipped(false);
    setIsAnalyzing(false);
    setProgress(null);
    setPvDemo(null);
    setIsLoadingPv(false);
  }, []);

  const handleAnalyzePgn = useCallback(async (sourceText?: string) => {
    const raw = (sourceText ?? pgnText).trim();
    abortRef.current?.abort();
    setParseError(null);
    setAnalysisError(null);
    setPvDemo(null);

    if (!raw) {
      setParseError('Please paste a PGN or upload a .pgn file first.');
      return;
    }

    const parsed = parsePgnGame(raw);
    if (parsed.ok === false) {
      setParseError(parsed.error);
      return;
    }

    const game = parsed.game;
    setImportedGame(game);
    setReport(null);
    setCurrentPly(game.moves.length > 0 ? 1 : 0);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsAnalyzing(true);
    setProgress({ completed: 0, total: game.moves.length });

    try {
      const inputs: MoveToClassifyInput[] = game.moves.map((m) => ({
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        san: m.san,
        from: m.from,
        to: m.to,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        isUserMove: true,
      }));

      const { moves: classifiedMoves } = await analyzeMovesWithClassification(inputs, {
        signal: controller.signal,
        analysisMode,
        enableBookMoves: true,
        onProgress: (completed, total, currentDepth) =>
          setProgress({ completed, total, currentDepth }),
      });

      if (controller.signal.aborted) return;

      const builtReport = buildFullGameAnalysisReport(game, classifiedMoves);
      setReport(builtReport);
      setCurrentPly(game.moves.length > 0 ? 1 : 0);
      setStage('overview');
    } catch (err) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Engine analysis failed.';
        setAnalysisError(msg);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsAnalyzing(false);
      }
    }
  }, [pgnText, analysisMode]);

  useEffect(() => {
    if (
      autoAnalyzeKey &&
      autoAnalyzeKey !== lastAutoAnalyzeKeyRef.current &&
      initialPgn &&
      initialPgn.trim()
    ) {
      lastAutoAnalyzeKeyRef.current = autoAnalyzeKey;
      setPgnText(initialPgn);
      void handleAnalyzePgn(initialPgn);
    }
  }, [autoAnalyzeKey, initialPgn, handleAnalyzePgn]);

  const handleUploadPgnFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setPgnText(content);
      setParseError(null);
      setAnalysisError(null);
    };
    reader.onerror = () => {
      setParseError('Could not read the uploaded .pgn file.');
    };
    reader.readAsText(file);
  };

  // Current selected move & classification
  const currentClassified: ClassifiedMoveResult | null =
    report && currentPly > 0 ? report.moves[currentPly - 1] ?? null : null;

  const currentEvalCp = currentClassified ? currentClassified.evalAfterCp : 0;
  const currentEvalLabel = currentClassified ? currentClassified.evalAfterLabel : '0.0';

  // Group moves into rows for Screen 1 Timeline Table: Move | White | Black | Evaluation
  const moveTimelineRows = useMemo(() => {
    if (!importedGame || !report) return [];
    const rows: Array<{
      moveNumber: number;
      white?: ClassifiedMoveResult;
      black?: ClassifiedMoveResult;
      rowEvalCp: number;
      rowEvalLabel: string;
    }> = [];

    for (let i = 0; i < report.moves.length; i++) {
      const cm = report.moves[i];
      if (cm.color === 'w') {
        rows.push({
          moveNumber: cm.moveNumber,
          white: cm,
          rowEvalCp: cm.evalAfterCp,
          rowEvalLabel: cm.evalAfterLabel,
        });
      } else {
        const last = rows[rows.length - 1];
        if (last && last.moveNumber === cm.moveNumber && !last.black) {
          last.black = cm;
          last.rowEvalCp = cm.evalAfterCp;
          last.rowEvalLabel = cm.evalAfterLabel;
        } else {
          rows.push({
            moveNumber: cm.moveNumber,
            black: cm,
            rowEvalCp: cm.evalAfterCp,
            rowEvalLabel: cm.evalAfterLabel,
          });
        }
      }
    }
    return rows;
  }, [importedGame, report]);

  // "Show Best Move" / "Continue Best Line" handler
  const handleShowBestMove = useCallback(async () => {
    if (!currentClassified) return;

    // If already demonstrating this ply, advance to next PV step
    if (pvDemo && pvDemo.basePly === currentClassified.ply) {
      if (pvDemo.stepIndex < pvDemo.steps.length - 1) {
        setPvDemo({
          ...pvDemo,
          stepIndex: pvDemo.stepIndex + 1,
        });
      }
      return;
    }

    setIsLoadingPv(true);
    try {
      let pvSans: string[] =
        currentClassified.bestLinePv && currentClassified.bestLinePv.length > 0
          ? currentClassified.bestLinePv
          : [];

      if (pvSans.length === 0) {
        try {
          const analysis = await analyzePositionStockfish18(currentClassified.fenBefore);
          if (analysis?.pv && analysis.pv.length > 0) {
            pvSans = analysis.pv;
          }
        } catch {
          // fallback to bestMoveFrom/To below
        }
      }

      const steps = buildLegalPvSteps(
        currentClassified.fenBefore,
        currentClassified.bestMoveFrom,
        currentClassified.bestMoveTo,
        pvSans
      );

      if (steps.length > 0) {
        setPvDemo({
          basePly: currentClassified.ply,
          steps,
          stepIndex: 0,
        });
      }
    } finally {
      setIsLoadingPv(false);
    }
  }, [currentClassified, pvDemo]);

  // Compute what the board on Screen 2 should display (actual game move vs PV demo)
  const isShowingPvDemo = Boolean(pvDemo && currentClassified && pvDemo.basePly === currentClassified.ply);
  const activePvStep = isShowingPvDemo && pvDemo ? pvDemo.steps[pvDemo.stepIndex] : null;

  const displayFen = activePvStep
    ? activePvStep.fenAfter
    : importedGame
      ? importedGame.fens[currentPly] || importedGame.initialFen
      : 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const displayLastMove = activePvStep
    ? { from: activePvStep.from, to: activePvStep.to }
    : currentClassified
      ? { from: currentClassified.from, to: currentClassified.to }
      : null;

  const displayClassification: MoveClassification | null = activePvStep
    ? 'best'
    : currentClassified?.classification ?? null;

  const isErrorClassification =
    currentClassified &&
    (currentClassified.classification === 'inaccuracy' ||
      currentClassified.classification === 'mistake' ||
      currentClassified.classification === 'blunder');

  const hasAlternativeBestMove = Boolean(
    currentClassified &&
      currentClassified.bestMoveFrom &&
      currentClassified.bestMoveTo &&
      currentClassified.bestMoveSan &&
      currentClassified.bestMoveSan !== currentClassified.san &&
      (isErrorClassification || currentClassified.coachFeedback.showBestMoveArrow)
  );

  const displaySuggestedArrow =
    !isShowingPvDemo && hasAlternativeBestMove && currentClassified?.bestMoveFrom && currentClassified?.bestMoveTo
      ? { from: currentClassified.bestMoveFrom, to: currentClassified.bestMoveTo }
      : null;

  // Touch swipe handlers for mobile board navigation
  const handleBoardTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) {
      touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    }
  };

  const handleBoardTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        goToPly(currentPly + 1);
      } else {
        goToPly(currentPly - 1);
      }
    }
  };

  // =========================================================================
  // STAGE 0: UPLOAD / PASTE PGN SCREEN
  // =========================================================================
  if (stage === 'upload') {
    return (
      <div id="pgn-tutor-upload-screen" className="mx-auto max-w-2xl space-y-4 animate-fadeIn">
        <div className="rounded-2xl border border-emerald-500/30 bg-[#121621] p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">
                  PGN Game Analysis &amp; Personal Tutor
                </h3>
                <p className="text-xs text-zinc-400">
                  Paste any PGN or upload a .pgn file for Stockfish move-by-move coaching.
                </p>
              </div>
            </div>

            <button
              type="button"
              id="btn-upload-pgn-file"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/90 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-400" />
              <span>Upload .pgn</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pgn,text/plain"
              className="hidden"
              onChange={handleUploadPgnFile}
            />
          </div>

          <textarea
            id="pgn-paste-textarea"
            value={pgnText}
            onChange={(e) => {
              setPgnText(e.target.value);
              if (parseError) setParseError(null);
            }}
            disabled={isAnalyzing}
            rows={7}
            placeholder={
              'Paste full PGN here...\n\n[Event "Casual Game"]\n[White "Player 1"]\n[Black "Player 2"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 ...'
            }
            className="w-full rounded-xl border border-zinc-700/80 bg-[#0b0e15] px-3.5 py-3 font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-400 focus:outline-none disabled:opacity-60"
          />

          {parseError && (
            <div
              id="pgn-parse-error"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          {analysisError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{analysisError}</span>
            </div>
          )}

          {isAnalyzing && progress && (
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-cyan-200">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                  Stockfish 19 NNUE ({ANALYSIS_MODE_PROFILES[analysisMode].shortLabel})
                  {progress.currentDepth ? ` • Depth ${progress.currentDepth}` : ''}
                </span>
                <span>
                  {progress.completed} / {progress.total} moves
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-all duration-200"
                  style={{
                    width: `${progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Adaptive Analysis Depth Mode Selector */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-black uppercase tracking-wider text-zinc-400">
                Engine Analysis Depth
              </span>
              <span className="text-[10px] font-semibold text-emerald-400/90">
                {getStockfishCapabilities().engineName} • NNUE Active • Hash{' '}
                {getStockfishCapabilities().configuredHashMb}MB
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['quick', 'deep', 'maximum'] as AnalysisMode[]).map((modeKey) => {
                const prof = ANALYSIS_MODE_PROFILES[modeKey];
                const active = analysisMode === modeKey;
                return (
                  <button
                    key={modeKey}
                    type="button"
                    id={`btn-pgn-mode-${modeKey}`}
                    disabled={isAnalyzing}
                    onClick={() => setAnalysisMode(modeKey)}
                    className={`rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 text-white shadow-sm'
                        : 'border-zinc-800 bg-[#0d1018] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <div className="text-xs font-black">{prof.shortLabel}</div>
                    <div className="text-[10px] text-zinc-400">
                      D{prof.targetDepth}–{prof.criticalDepth} • PV{prof.multiPv}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-zinc-500">
              {ANALYSIS_MODE_PROFILES[analysisMode].description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              id="btn-analyze-pgn-submit"
              onClick={() => handleAnalyzePgn()}
              disabled={isAnalyzing || !pgnText.trim()}
              className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3 text-sm font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110 disabled:opacity-50 cursor-pointer transition-all"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing Game...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Analyze Game</span>
                </>
              )}
            </button>

            {pgnText.trim() && !isAnalyzing && (
              <button
                type="button"
                onClick={() => {
                  setPgnText('');
                  setParseError(null);
                  setAnalysisError(null);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-3 text-xs font-bold text-zinc-300 hover:bg-zinc-700 cursor-pointer transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 1: PGN GAME OVERVIEW (NO CHESSBOARD — EVAL BAR + TABLE + DO ANALYSIS)
  // =========================================================================
  if (stage === 'overview' && importedGame && report) {
    const overviewEvalCp = currentClassified ? currentClassified.evalAfterCp : 0;
    const overviewEvalLabel = currentClassified ? currentClassified.evalAfterLabel : '0.0';

    return (
      <div id="pgn-tutor-overview-screen" className="mx-auto max-w-3xl space-y-4 animate-fadeIn">
        {/* Game Metadata Header */}
        <div className="rounded-2xl border border-zinc-800 bg-[#121621] p-4 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                PGN Game Overview
              </span>
              <h3 className="text-base sm:text-lg font-black text-white mt-0.5">
                {importedGame.headers.White}
                {importedGame.headers.WhiteElo ? ` (${importedGame.headers.WhiteElo})` : ''}{' '}
                <span className="text-zinc-500 font-semibold">vs</span>{' '}
                {importedGame.headers.Black}
                {importedGame.headers.BlackElo ? ` (${importedGame.headers.BlackElo})` : ''}
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                {report.openingName}
                {importedGame.headers.Event ? ` • ${importedGame.headers.Event}` : ''}
                {importedGame.headers.Date ? ` • ${importedGame.headers.Date}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-black text-amber-300">
                {importedGame.headers.Result || '*'}
              </span>
              <button
                type="button"
                onClick={() => {
                  resetTemporarySession();
                  setStage('upload');
                }}
                className="rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 hover:bg-zinc-700 cursor-pointer"
              >
                New PGN
              </button>
            </div>
          </div>
        </div>

        {/* Evaluation Bar + Move-by-Move Evaluation Timeline Table */}
        <div className="rounded-2xl border border-zinc-800 bg-[#121621] p-4 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
              Move-by-Move Evaluation Timeline ({importedGame.moves.length} half-moves)
            </span>
            <span className="text-[11px] text-zinc-400">
              Select any move to preview evaluation
            </span>
          </div>

          <div className="flex items-stretch gap-3 sm:gap-4">
            {/* Vertical Evaluation Bar */}
            <div className="flex flex-col items-center gap-1 shrink-0">
              <span className="text-[9px] font-bold uppercase text-zinc-500">Eval</span>
              <VerticalEvalBar
                evalCp={overviewEvalCp}
                evalLabel={overviewEvalLabel}
                className="flex-1 min-h-[280px] max-h-[420px]"
              />
            </div>

            {/* Clean 4-Column Scrollable Table: Move | White | Black | Evaluation */}
            <div className="flex-1 min-w-0 max-h-[420px] overflow-y-auto rounded-xl border border-zinc-800 bg-[#0c0f17]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-[#151926] border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="py-2.5 px-3 font-black w-14">Move</th>
                    <th className="py-2.5 px-3 font-black">White</th>
                    <th className="py-2.5 px-3 font-black">Black</th>
                    <th className="py-2.5 px-3 font-black text-right w-24">Evaluation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {moveTimelineRows.map((row) => {
                    const whiteSelected = row.white && currentPly === row.white.ply;
                    const blackSelected = row.black && currentPly === row.black.ply;
                    const activeRowEvalCp = whiteSelected && row.white
                      ? row.white.evalAfterCp
                      : blackSelected && row.black
                        ? row.black.evalAfterCp
                        : row.rowEvalCp;
                    const activeRowEvalLabel = whiteSelected && row.white
                      ? row.white.evalAfterLabel
                      : blackSelected && row.black
                        ? row.black.evalAfterLabel
                        : row.rowEvalLabel;

                    return (
                      <tr
                        key={row.moveNumber}
                        className={`transition-colors ${
                          whiteSelected || blackSelected
                            ? 'bg-emerald-500/10'
                            : 'hover:bg-zinc-800/30'
                        }`}
                      >
                        <td className="py-2 px-3 font-mono font-bold text-zinc-500">
                          {row.moveNumber}.
                        </td>
                        <td className="py-1.5 px-2">
                          {row.white ? (
                            <button
                              type="button"
                              onClick={() => goToPly(row.white!.ply)}
                              onDoubleClick={() => {
                                goToPly(row.white!.ply);
                                setStage('board');
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono font-bold transition-all cursor-pointer ${
                                whiteSelected
                                  ? 'bg-emerald-400 text-zinc-950 shadow-sm'
                                  : 'bg-zinc-100/10 text-zinc-100 hover:bg-zinc-100/20'
                              }`}
                            >
                              <span>{row.white.san}</span>
                              <MoveClassificationIcon
                                classification={row.white.classification}
                                size="sm"
                              />
                            </button>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2">
                          {row.black ? (
                            <button
                              type="button"
                              onClick={() => goToPly(row.black!.ply)}
                              onDoubleClick={() => {
                                goToPly(row.black!.ply);
                                setStage('board');
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono font-bold transition-all cursor-pointer ${
                                blackSelected
                                  ? 'bg-emerald-400 text-zinc-950 shadow-sm'
                                  : 'bg-zinc-800/90 text-zinc-300 border border-zinc-700/60 hover:bg-zinc-700'
                              }`}
                            >
                              <span>{row.black.san}</span>
                              <MoveClassificationIcon
                                classification={row.black.classification}
                                size="sm"
                              />
                            </button>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-black">
                          <span
                            className={
                              activeRowEvalCp > 50
                                ? 'text-emerald-300'
                                : activeRowEvalCp < -50
                                  ? 'text-rose-300'
                                  : 'text-zinc-300'
                            }
                          >
                            {formatEvalDisplay(activeRowEvalCp, activeRowEvalLabel)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Prominent DO ANALYSIS Button */}
        <button
          type="button"
          id="btn-pgn-do-analysis"
          onClick={() => {
            if (currentPly === 0 && importedGame.moves.length > 0) {
              setCurrentPly(1);
            }
            setStage('board');
          }}
          className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-emerald-400 px-6 py-4 text-sm sm:text-base font-black uppercase tracking-widest text-zinc-950 shadow-xl shadow-emerald-950/30 hover:brightness-110 active:scale-[0.99] cursor-pointer transition-all"
        >
          <Play className="h-5 w-5 fill-zinc-950" />
          <span>DO ANALYSIS</span>
        </button>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 2: INTERACTIVE CHESS ANALYSIS BOARD + PERSONAL TUTOR
  // =========================================================================
  if (stage === 'board' && importedGame && report) {
    const activeClassificationMeta = displayClassification
      ? CLASSIFICATION_META[displayClassification]
      : null;

    return (
      <div id="pgn-tutor-board-screen" className="mx-auto max-w-3xl space-y-4 animate-fadeIn">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#121621] px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setStage('overview')}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Overview</span>
          </button>

          <div className="text-center min-w-0">
            <div className="truncate text-xs sm:text-sm font-black text-white">
              {importedGame.headers.White} vs {importedGame.headers.Black}
            </div>
            <div className="text-[10px] font-semibold text-zinc-400">
              Use ← / → keys or swipe board to navigate
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsFlipped((f) => !f)}
              title="Flip Board"
              className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
            >
              <FlipVertical2 className="h-3.5 w-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Flip</span>
            </button>
            <button
              type="button"
              id="btn-pgn-view-summary"
              onClick={() => setStage('summary')}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-yellow-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 cursor-pointer"
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Summary</span>
            </button>
          </div>
        </div>

        {/* Dedicated Board Area: Vertical Eval Bar + Interactive Chessboard + Top-Right Move Indicator */}
        <div
          onTouchStart={handleBoardTouchStart}
          onTouchEnd={handleBoardTouchEnd}
          className="mx-auto w-full max-w-[520px] space-y-2.5"
        >
          {/* Top-Right Move Classification Indicator Bar */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="text-xs font-bold text-zinc-300">
              {isShowingPvDemo && activePvStep ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300 font-black">
                  <Eye className="h-3.5 w-3.5" />
                  Best Line: {activePvStep.san} ({(pvDemo?.stepIndex ?? 0) + 1}/{pvDemo?.steps.length ?? 1})
                </span>
              ) : currentClassified ? (
                <span>
                  Move{' '}
                  <strong className="text-white font-mono">
                    {currentClassified.moveNumber}
                    {currentClassified.color === 'w' ? '.' : '...'} {currentClassified.san}
                  </strong>{' '}
                  <span className="text-zinc-400">
                    ({currentClassified.color === 'w' ? 'White' : 'Black'})
                  </span>
                </span>
              ) : (
                <span className="text-zinc-400">Starting Position</span>
              )}
            </div>

            {/* Top-Right Classification Badge */}
            <div id="pgn-board-top-right-badge" className="shrink-0">
              {activeClassificationMeta && displayClassification ? (
                <MoveClassificationBadge classification={displayClassification} size="md" />
              ) : (
                <span className="rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-[11px] font-bold text-zinc-400">
                  Start
                </span>
              )}
            </div>
          </div>

          {/* Eval Bar + Responsive Chessboard */}
          <div className="flex items-stretch gap-2 sm:gap-3 w-full">
            <VerticalEvalBar
              evalCp={currentEvalCp}
              evalLabel={currentEvalLabel}
              compact
              className="shrink-0"
            />
            <div className="relative flex-1 min-w-0">
              <Chessboard
                fen={displayFen}
                flipped={isFlipped}
                theme={boardTheme}
                lastMove={displayLastMove}
                moveClassification={displayClassification}
                showMoveArrow={true}
                suggestedMoveArrow={displaySuggestedArrow}
                interactive={false}
              />
            </div>
          </div>

          {/* Move Navigation Controls (First / Previous / Counter / Next / Last) */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#121621] px-2.5 py-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => goToPly(0)}
                disabled={currentPly === 0}
                title="First move"
                className="rounded-lg border border-zinc-700/80 bg-zinc-800/80 p-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                id="btn-pgn-prev-move"
                onClick={() => goToPly(currentPly - 1)}
                disabled={currentPly === 0}
                className="flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/80 px-3 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Prev</span>
              </button>
            </div>

            <div className="text-center">
              <span className="text-xs font-mono font-black text-white">
                {currentPly} / {maxPly}
              </span>
              <span className="block text-[10px] font-bold text-zinc-400">
                Eval: {formatEvalDisplay(currentEvalCp, currentEvalLabel)}
                {currentClassified?.searchDepth
                  ? ` • Depth ${currentClassified.searchDepth}${
                      currentClassified.wasCriticalDeepSearch ? ' (Deep)' : ''
                    }`
                  : ''}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                id="btn-pgn-next-move"
                onClick={() => goToPly(currentPly + 1)}
                disabled={currentPly >= maxPly}
                className="flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-black text-zinc-950 hover:bg-emerald-400 disabled:opacity-40 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => goToPly(maxPly)}
                disabled={currentPly >= maxPly}
                title="Last move"
                className="rounded-lg border border-zinc-700/80 bg-zinc-800/80 p-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* ================================================================= */}
        {/* BELOW BOARD: MOVE-BY-MOVE PERSONAL TUTOR (CURRENT MOVE ONLY)      */}
        {/* ================================================================= */}
        <div
          id="pgn-personal-tutor-panel"
          className="rounded-2xl border border-zinc-800 bg-[#121621] p-4 sm:p-5 shadow-xl space-y-4"
        >
          {!currentClassified ? (
            <div className="flex items-center justify-between gap-3 py-2">
              <div className="space-y-1">
                <h4 className="text-sm font-black text-white">Ready to Begin Game Review</h4>
                <p className="text-xs text-zinc-400">
                  Press <strong className="text-emerald-400">Next</strong> (or the{' '}
                  <strong className="text-zinc-200">→</strong> arrow key) to step through move 1 with your personal chess tutor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => goToPly(1)}
                disabled={maxPly === 0}
                className="shrink-0 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-zinc-950 hover:bg-emerald-400 cursor-pointer"
              >
                Start Move 1 →
              </button>
            </div>
          ) : isErrorClassification ? (
            /* DIRECT 7-POINT TEACHING FORMAT FOR INACCURACY / MISTAKE / BLUNDER */
            <div className="space-y-3.5">
              {/* Header + Visual Demo Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <h4 className="text-sm font-black text-white">
                    Personal Tutor — Coaching Moment
                  </h4>
                </div>
                <MoveClassificationBadge classification={currentClassified.classification} size="md" />
              </div>

              {/* 7-Point Structured Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {/* 1. Your Move */}
                <div className="rounded-xl border border-zinc-800 bg-[#0d1018] p-3">
                  <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    1. Your Move
                  </div>
                  <div className="mt-1 font-mono text-sm font-black text-white">
                    {currentClassified.moveNumber}
                    {currentClassified.color === 'w' ? '.' : '...'} {currentClassified.san}{' '}
                    <span className="font-sans text-xs font-semibold text-zinc-400">
                      ({currentClassified.movementDetails.pieceName}: {currentClassified.from} → {currentClassified.to})
                    </span>
                  </div>
                </div>

                {/* 2. Classification */}
                <div className="rounded-xl border border-zinc-800 bg-[#0d1018] p-3">
                  <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    2. Classification
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <MoveClassificationBadge classification={currentClassified.classification} size="sm" />
                    <span className="text-zinc-400 font-semibold">
                      ({currentClassified.evalLossCp} cp loss • Eval {formatEvalDisplay(currentClassified.evalAfterCp, currentClassified.evalAfterLabel)})
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. Why It Was Wrong */}
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5">
                <div className="text-[10px] font-black uppercase tracking-wider text-rose-400">
                  3. Why It Was Wrong
                </div>
                <p className="mt-1 text-xs sm:text-sm leading-relaxed text-zinc-200">
                  {currentClassified.coachFeedback.playedExplanation}
                </p>
              </div>

              {/* 4. The Correct Move + 5. Why You Should Have Played It */}
              {currentClassified.bestMoveSan && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                        4. The Correct Move
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-black text-white">
                        {currentClassified.moveNumber}
                        {currentClassified.color === 'w' ? '.' : '...'} {currentClassified.bestMoveSan}
                        {currentClassified.bestMoveFrom && currentClassified.bestMoveTo && (
                          <span className="ml-1.5 font-sans text-xs font-semibold text-emerald-300">
                            ({currentClassified.bestMoveFrom} → {currentClassified.bestMoveTo}, shown with green arrow)
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Visual Move Demonstration Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {!isShowingPvDemo ? (
                        <button
                          type="button"
                          id="btn-show-best-move"
                          onClick={handleShowBestMove}
                          disabled={isLoadingPv}
                          className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-zinc-950 shadow-md hover:bg-emerald-400 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                          {isLoadingPv ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                          <span>Show Best Move</span>
                        </button>
                      ) : (
                        <>
                          {pvDemo && pvDemo.stepIndex < pvDemo.steps.length - 1 && (
                            <button
                              type="button"
                              id="btn-continue-best-line"
                              onClick={handleShowBestMove}
                              className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-zinc-950 shadow-md hover:bg-emerald-400 cursor-pointer transition-colors"
                            >
                              <FastForward className="h-3.5 w-3.5" />
                              <span>Continue Best Line</span>
                            </button>
                          )}
                          <button
                            type="button"
                            id="btn-return-game-position"
                            onClick={() => setPvDemo(null)}
                            className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25 cursor-pointer transition-colors"
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                            <span>Return to Game Position</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 5. Why You Should Have Played It */}
                  <div className="border-t border-emerald-500/20 pt-2">
                    <div className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                      5. Why You Should Have Played It
                    </div>
                    <p className="mt-1 text-xs sm:text-sm leading-relaxed text-zinc-200">
                      {currentClassified.coachFeedback.bestMoveExplanation ||
                        `${currentClassified.bestMoveSan} maintains stronger piece coordination and avoids giving the opponent tactical counterplay.`}
                    </p>
                  </div>
                </div>
              )}

              {/* 6. What Happens If You Play the Correct Move? & 7. What You Actually Allowed */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-cyan-400">
                    6. What Happens If You Play the Correct Move?
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-200">
                    {currentClassified.coachFeedback.whatHappensIfBest ||
                      'You keep your pieces well-coordinated, maintain a healthier evaluation, and stay in control of the key squares.'}
                  </p>
                </div>

                <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                    7. What You Actually Allowed
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-200">
                    {currentClassified.coachFeedback.whatYouAllowed ||
                      'The played move gave the opponent an improved position and active counterplay.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            /* STRONG / SOUND MOVE EXPLANATION (Brilliant, Great, Best, Excellent, Good, Book, Forced) */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <h4 className="text-sm font-black text-white">
                    {currentClassified.moveNumber}
                    {currentClassified.color === 'w' ? '.' : '...'} {currentClassified.san} —{' '}
                    {CLASSIFICATION_META[currentClassified.classification].label}
                  </h4>
                </div>
                <MoveClassificationBadge classification={currentClassified.classification} size="md" />
              </div>

              <p className="text-xs sm:text-sm leading-relaxed text-zinc-200">
                {currentClassified.coachFeedback.playedExplanation}
              </p>

              {/* For Good moves with a stronger engine alternative, offer optional Show Best Move */}
              {hasAlternativeBestMove && currentClassified.bestMoveSan && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-zinc-200">
                    <span className="font-black text-emerald-400">Stronger Alternative:</span>{' '}
                    <span className="font-mono font-bold text-white">{currentClassified.bestMoveSan}</span>
                    {currentClassified.coachFeedback.bestMoveExplanation && (
                      <span className="block text-zinc-300 mt-0.5">
                        {currentClassified.coachFeedback.bestMoveExplanation}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {!isShowingPvDemo ? (
                      <button
                        type="button"
                        onClick={handleShowBestMove}
                        disabled={isLoadingPv}
                        className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Show Best Move</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPvDemo(null)}
                        className="flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span>Return to Game Position</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Engine MultiPV Candidate Moves Strip (when available) */}
          {currentClassified &&
            currentClassified.topCandidates &&
            currentClassified.topCandidates.length > 1 && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-zinc-400">
                  <span>Engine Top Candidate Lines (MultiPV {currentClassified.topCandidates.length})</span>
                  {currentClassified.searchDepth ? (
                    <span className="text-cyan-400">Depth {currentClassified.searchDepth}</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {currentClassified.topCandidates.slice(0, 5).map((cand, idx) => (
                    <span
                      key={`${cand.uci}-${idx}`}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11px] ${
                        cand.san === currentClassified.san
                          ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 font-black'
                          : 'border-zinc-800 bg-[#0d1018] text-zinc-300'
                      }`}
                    >
                      <span className="text-zinc-500">#{idx + 1}</span>
                      <span>{cand.san}</span>
                      <span className="text-zinc-400">
                        ({formatEvalDisplay(cand.scoreCp, cand.mate !== undefined ? `${cand.mate > 0 ? '+' : '-'}M${Math.abs(cand.mate)}` : undefined)})
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}

          {/* Prompt to view final Analysis Completion Screen when at last move */}
          {currentPly >= maxPly && maxPly > 0 && (
            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-amber-300">
                You&apos;ve reached the end of the game!
              </span>
              <button
                type="button"
                onClick={() => setStage('summary')}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-emerald-400 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-950 hover:brightness-110 cursor-pointer"
              >
                <Award className="h-4 w-4" />
                <span>Finish &amp; View Summary</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SCREEN 3: ANALYSIS COMPLETION SCREEN
  // =========================================================================
  if (stage === 'summary' && importedGame && report) {
    const finalMove = report.moves[report.moves.length - 1];
    const finalEval = finalMove
      ? formatEvalDisplay(finalMove.evalAfterCp, finalMove.evalAfterLabel)
      : '0.0';

    return (
      <div id="pgn-tutor-summary-screen" className="mx-auto max-w-3xl space-y-4 animate-fadeIn">
        {/* Completion Header */}
        <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#141a29] via-[#121621] to-[#0f171b] p-5 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-400">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  Game Analysis Complete
                </span>
                <h3 className="text-base sm:text-lg font-black text-white">
                  {importedGame.headers.White} vs {importedGame.headers.Black}
                </h3>
                <p className="text-xs text-zinc-400">
                  {report.openingName} • {report.totalPlies} moves analyzed • Final Eval:{' '}
                  <strong className="text-zinc-200 font-mono">{finalEval}</strong>
                </p>
              </div>
            </div>

            <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-black text-emerald-300">
              {report.winnerLabel} ({importedGame.headers.Result || '*'})
            </span>
          </div>

          {/* Accuracy Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-zinc-800 bg-[#0d1018] p-3.5 text-center">
              <div className="text-[11px] font-bold text-zinc-400">
                {importedGame.headers.White} (White)
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-black text-white">
                {report.whiteAccuracy}%
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                Accuracy
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-[#0d1018] p-3.5 text-center">
              <div className="text-[11px] font-bold text-zinc-400">
                {importedGame.headers.Black} (Black)
              </div>
              <div className="mt-1 text-2xl sm:text-3xl font-black text-white">
                {report.blackAccuracy}%
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                Accuracy
              </div>
            </div>
          </div>
        </div>

        {/* Full Classification Breakdown Tables (White & Black) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <MoveClassificationSummaryTable
            summary={report.whiteSummary}
            title={`${importedGame.headers.White} (White)`}
            subtitle={`Accuracy ${report.whiteAccuracy}%`}
          />
          <MoveClassificationSummaryTable
            summary={report.blackSummary}
            title={`${importedGame.headers.Black} (Black)`}
            subtitle={`Accuracy ${report.blackAccuracy}%`}
          />
        </div>

        {/* Coach Game Review */}
        <div className="rounded-2xl border border-zinc-800 bg-[#121621] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-400" />
            <h4 className="text-xs font-black uppercase tracking-wider text-zinc-200">
              Coach Game Review
            </h4>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-zinc-300">
            <div className="rounded-xl bg-[#0d1018] border border-zinc-800/80 p-3">
              <span className="font-black text-emerald-400 block mb-1">Opening</span>
              {report.review.openingPerformance}
            </div>
            <div className="rounded-xl bg-[#0d1018] border border-zinc-800/80 p-3">
              <span className="font-black text-cyan-400 block mb-1">Middlegame</span>
              {report.review.middlegameStrategy}
            </div>
            <div className="rounded-xl bg-[#0d1018] border border-zinc-800/80 p-3">
              <span className="font-black text-amber-400 block mb-1">Tactical Moments</span>
              {report.review.tacticalOpportunities}
            </div>
            <div className="rounded-xl bg-[#0d1018] border border-zinc-800/80 p-3">
              <span className="font-black text-purple-400 block mb-1">Endgame &amp; Turning Points</span>
              {report.review.endgameTechnique}
            </div>
          </div>

          {report.turningPoints.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-zinc-400">
                <Target className="h-3.5 w-3.5 text-rose-400" />
                <span>Critical Turning Points</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {report.turningPoints.map((tp) => (
                  <button
                    key={tp.ply}
                    type="button"
                    onClick={() => {
                      goToPly(tp.ply);
                      setStage('board');
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-800/90 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:border-emerald-400 cursor-pointer transition-colors"
                  >
                    {tp.moveNumber}
                    {tp.color === 'w' ? '.' : '...'} {tp.san} ({tp.evalBeforeLabel} → {tp.evalAfterLabel})
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* EXACTLY TWO PRIMARY BOTTOM ACTION BUTTONS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            id="btn-pgn-go-home"
            onClick={() => {
              resetTemporarySession();
              setStage('upload');
              onGoBackHome?.();
            }}
            className="flex items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-800/90 px-6 py-4 text-sm font-black uppercase tracking-wider text-white hover:bg-zinc-700 cursor-pointer transition-all"
          >
            <Home className="h-4 w-4 text-cyan-400" />
            <span>GO BACK HOME</span>
          </button>

          <button
            type="button"
            id="btn-pgn-analyze-again"
            onClick={() => {
              resetTemporarySession();
              setStage('upload');
            }}
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-6 py-4 text-sm font-black uppercase tracking-wider text-zinc-950 shadow-lg hover:brightness-110 cursor-pointer transition-all"
          >
            <RotateCcw className="h-4 w-4" />
            <span>ANALYZE AGAIN</span>
          </button>
        </div>
      </div>
    );
  }

  return null;
};
