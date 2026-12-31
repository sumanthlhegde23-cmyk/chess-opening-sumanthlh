import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Chess, Square } from 'chess.js';
import {
  ArrowLeft,
  Cpu,
  RotateCcw,
  Repeat,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Copy,
  Check,
  FileText,
  Camera,
  Video,
  Hash,
  Upload,
  Loader2,
  AlertCircle,
  Play,
  Link2,
} from 'lucide-react';
import { Chessboard } from './Chessboard';
import {
  evaluatePositionTopMoves,
  formatEvalScore,
  prepareStockfish,
  PositionEvalResult,
} from '../utils/stockfishService';
import { computeEvalBarWhitePercent, formatEvalDisplay, PgnAnalysisPanel } from './PgnAnalysisPanel';
import { analyzeChessScreenshot, validateChessFen } from '../utils/screenshotAnalyzer';
import {
  analyzeChessVideoToPgn,
  analyzeChessVideoUrlToPgn,
  VideoAnalysisProgress,
} from '../utils/videoAnalyzer';
import { parsePgnGame } from '../utils/pgnParser';
import { chessAudio } from '../utils/sound';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

interface AnalysisMoveEntry {
  san: string;
  from: string;
  to: string;
  fen: string;
}

interface AnalysisBoardScreenProps {
  boardTheme: string;
  onBackHome: () => void;
}

type ImportMode = 'pgn' | 'fen' | 'screenshot' | 'video';

export const AnalysisBoardScreen: React.FC<AnalysisBoardScreenProps> = ({
  boardTheme,
  onBackHome,
}) => {
  const [baseFen, setBaseFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<AnalysisMoveEntry[]>([]);
  const [currentPly, setCurrentPly] = useState<number>(0); // 0 = baseFen, 1 = after moves[0], ...
  const [flipped, setFlipped] = useState<boolean>(false);
  const [engineEnabled, setEngineEnabled] = useState<boolean>(true);
  const [multiPvCount, setMultiPvCount] = useState<number>(3);
  const [evalResult, setEvalResult] = useState<PositionEvalResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [copiedType, setCopiedType] = useState<'fen' | 'pgn' | null>(null);

  // Import panel state
  const [importMode, setImportMode] = useState<ImportMode>('pgn');
  const [pgnInput, setPgnInput] = useState<string>('');
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [activeFullPgn, setActiveFullPgn] = useState<string | null>(null);
  const [autoAnalyzeKey, setAutoAnalyzeKey] = useState<number>(0);

  const [fenInput, setFenInput] = useState<string>('');
  const [fenError, setFenError] = useState<string | null>(null);

  const [screenshotLoading, setScreenshotLoading] = useState<boolean>(false);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [screenshotNote, setScreenshotNote] = useState<string | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement>(null);

  const [videoUrlInput, setVideoUrlInput] = useState<string>('');
  const [videoLoading, setVideoLoading] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<VideoAnalysisProgress | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoNote, setVideoNote] = useState<string | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const evalReqIdRef = useRef<number>(0);

  const currentFen = useMemo(() => {
    if (currentPly <= 0) return baseFen;
    return moves[currentPly - 1]?.fen || baseFen;
  }, [baseFen, moves, currentPly]);

  const lastMove = useMemo(() => {
    if (currentPly <= 0) return null;
    const entry = moves[currentPly - 1];
    return entry ? { from: entry.from, to: entry.to } : null;
  }, [moves, currentPly]);

  // Warm up Stockfish worker on mount
  useEffect(() => {
    prepareStockfish().catch(() => {});
  }, []);

  // Run live Stockfish MultiPV (2-3 lines) on every position starting from move 0
  useEffect(() => {
    if (!engineEnabled) {
      setIsEvaluating(false);
      return;
    }

    const reqId = ++evalReqIdRef.current;
    setIsEvaluating(true);

    const timer = window.setTimeout(async () => {
      try {
        const res = await evaluatePositionTopMoves(currentFen, {
          multiPv: multiPvCount,
          depth: 16,
          movetimeMs: 650,
          useWorker: true,
        });
        if (evalReqIdRef.current === reqId) {
          setEvalResult(res);
          setIsEvaluating(false);
        }
      } catch {
        if (evalReqIdRef.current === reqId) {
          setIsEvaluating(false);
        }
      }
    }, 80);

    return () => {
      window.clearTimeout(timer);
    };
  }, [currentFen, engineEnabled, multiPvCount]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentPly((p) => Math.min(moves.length, p + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setCurrentPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setCurrentPly(moves.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moves.length]);

  const handlePlayMove = useCallback(
    (from: string, to: string, san: string) => {
      try {
        const chess = new Chess(currentFen);
        const applied = chess.move({ from: from as Square, to: to as Square, promotion: 'q' }) || chess.move(san);
        if (!applied) return;
        const truncated = moves.slice(0, currentPly);
        const nextMoves: AnalysisMoveEntry[] = [
          ...truncated,
          { san: applied.san, from: applied.from, to: applied.to, fen: chess.fen() },
        ];
        setMoves(nextMoves);
        setCurrentPly(nextMoves.length);
      } catch {
        // ignore illegal move
      }
    },
    [currentFen, moves, currentPly]
  );

  const handlePlayEngineLineMove = useCallback(
    (uci: string, san: string) => {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      chessAudio.playMove();
      handlePlayMove(from, to, san);
    },
    [handlePlayMove]
  );

  const handleResetBoard = () => {
    setBaseFen(START_FEN);
    setMoves([]);
    setCurrentPly(0);
    setActiveFullPgn(null);
  };

  const loadPgnIntoBoard = (rawPgn: string, alsoOpenFullReport = false) => {
    setPgnError(null);
    const trimmed = rawPgn.trim();
    if (!trimmed) {
      setPgnError('Paste a PGN or move sequence first.');
      return;
    }
    try {
      const outcome = parsePgnGame(trimmed);
      if ('error' in outcome) {
        setPgnError(outcome.error || 'Could not parse PGN.');
        return;
      }
      const chess = new Chess(outcome.game.initialFen || START_FEN);
      const loadedMoves: AnalysisMoveEntry[] = [];
      for (const m of outcome.game.moves) {
        const applied = chess.move(m.san);
        if (!applied) break;
        loadedMoves.push({
          san: applied.san,
          from: applied.from,
          to: applied.to,
          fen: chess.fen(),
        });
      }
      setBaseFen(outcome.game.initialFen || START_FEN);
      setMoves(loadedMoves);
      setCurrentPly(loadedMoves.length > 0 ? 1 : 0);
      if (alsoOpenFullReport) {
        setActiveFullPgn(trimmed);
        setAutoAnalyzeKey((k) => k + 1);
      }
    } catch (err) {
      setPgnError(err instanceof Error ? err.message : 'Could not parse PGN.');
    }
  };

  const handleLoadFen = () => {
    setFenError(null);
    const check = validateChessFen(fenInput);
    if (!check.valid || !check.normalizedFen) {
      setFenError(check.error || 'Invalid FEN string.');
      return;
    }
    setBaseFen(check.normalizedFen);
    setMoves([]);
    setCurrentPly(0);
    setActiveFullPgn(null);
  };

  const handleScreenshotUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setScreenshotLoading(true);
    setScreenshotError(null);
    setScreenshotNote(null);
    try {
      const res = await analyzeChessScreenshot(file);
      const check = validateChessFen(res.fen);
      if (!check.valid || !check.normalizedFen) {
        throw new Error(check.error || 'Detected FEN was not legal.');
      }
      setBaseFen(check.normalizedFen);
      setMoves([]);
      setCurrentPly(0);
      setFlipped(res.orientation === 'black');
      setActiveFullPgn(null);
      setScreenshotNote(`Position loaded from screenshot (${res.confidence} confidence). Stockfish is now evaluating.`);
    } catch (err) {
      setScreenshotError(err instanceof Error ? err.message : 'Failed to analyze screenshot.');
    } finally {
      setScreenshotLoading(false);
    }
  };

  const handleVideoFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setVideoLoading(true);
    setVideoError(null);
    setVideoNote(null);
    setVideoProgress(null);
    try {
      const res = await analyzeChessVideoToPgn(file, (p) => setVideoProgress(p));
      setPgnInput(res.pgn);
      loadPgnIntoBoard(res.pgn, true);
      setFlipped(res.orientation === 'black');
      setVideoNote(`Extracted ${res.movesCount} moves from video (${res.confidence} confidence).`);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Failed to analyze video.');
    } finally {
      setVideoLoading(false);
    }
  };

  const handleVideoUrlAnalyze = async () => {
    const trimmed = videoUrlInput.trim();
    if (!trimmed) {
      setVideoError('Enter a chess video link first.');
      return;
    }
    setVideoLoading(true);
    setVideoError(null);
    setVideoNote(null);
    setVideoProgress(null);
    try {
      const res = await analyzeChessVideoUrlToPgn(trimmed, (p) => setVideoProgress(p));
      setPgnInput(res.pgn);
      loadPgnIntoBoard(res.pgn, true);
      setFlipped(res.orientation === 'black');
      setVideoNote(`Extracted ${res.movesCount} moves from video URL.`);
    } catch (err) {
      setVideoError(err instanceof Error ? err.message : 'Failed to analyze video URL.');
    } finally {
      setVideoLoading(false);
    }
  };

  const handleCopy = (type: 'fen' | 'pgn') => {
    const text =
      type === 'fen'
        ? currentFen
        : moves
            .map((m, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${m.san}` : m.san))
            .join(' ');
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedType(type);
    window.setTimeout(() => setCopiedType(null), 1600);
  };

  // Best-move arrow from Stockfish top line
  const bestMoveArrow = useMemo(() => {
    if (!engineEnabled || !evalResult?.candidates?.[0]) return null;
    const uci = evalResult.candidates[0].uci;
    if (!uci || uci.length < 4) return null;
    return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
  }, [engineEnabled, evalResult]);

  const topCandidate = evalResult?.candidates?.[0];
  const topEvalCp = topCandidate?.scoreCp ?? 0;
  const topEvalLabel =
    topCandidate?.mate !== undefined
      ? formatEvalScore(topCandidate.scoreCp, topCandidate.mate)
      : undefined;
  const whiteBarPct = computeEvalBarWhitePercent(topEvalCp, topEvalLabel);
  const formattedEval = formatEvalDisplay(topEvalCp, topEvalLabel);

  const movePairs: {
    moveNumber: number;
    white?: { ply: number; san: string };
    black?: { ply: number; san: string };
  }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    movePairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: { ply: i + 1, san: moves[i].san },
      black: moves[i + 1] ? { ply: i + 2, san: moves[i + 1].san } : undefined,
    });
  }

  return (
    <div id="analysis-board-screen" className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#272e39] bg-[#191d24] px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackHome}
            className="rounded border border-[#272e39] bg-[#12151a] p-1.5 text-slate-400 hover:bg-[#212731] hover:text-slate-100 transition-colors cursor-pointer"
            aria-label="Back to home"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-base font-semibold text-slate-100">Stockfish Analysis Board</h1>
            <p className="text-[11px] text-slate-400">
              Live multi-line engine evaluation from move 1 · Play freely or import a game below
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="inline-flex items-center gap-1.5 rounded border border-[#272e39] bg-[#12151a] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            <Repeat className="h-3.5 w-3.5 text-teal-400" />
            <span>Flip</span>
          </button>
          <button
            type="button"
            onClick={handleResetBoard}
            className="inline-flex items-center gap-1.5 rounded border border-[#272e39] bg-[#12151a] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-indigo-300" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopy('fen')}
            className="inline-flex items-center gap-1 rounded border border-[#272e39] bg-[#12151a] px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            {copiedType === 'fen' ? <Check className="h-3.5 w-3.5 text-teal-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>FEN</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopy('pgn')}
            className="inline-flex items-center gap-1 rounded border border-[#272e39] bg-[#12151a] px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-[#212731] transition-colors cursor-pointer"
          >
            {copiedType === 'pgn' ? <Check className="h-3.5 w-3.5 text-teal-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>PGN</span>
          </button>
        </div>
      </div>

      {/* Main Analysis Workspace: Eval Bar + Board + Stockfish MultiPV Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left: Responsive Eval Bar (Horizontal on Mobile, Vertical on Desktop) + Interactive Chessboard */}
        <div className="lg:col-span-7 flex flex-col sm:flex-row items-stretch justify-center gap-2 sm:gap-2.5">
          {/* Mobile Horizontal Eval Bar (gives chessboard full phone width) */}
          <div
            aria-label={`Stockfish evaluation ${formattedEval}`}
            className="sm:hidden w-full max-w-[560px] mx-auto h-6 rounded-[4px] border border-[#323a46] bg-[#101318] overflow-hidden flex relative select-none"
          >
            <div
              className="h-full bg-[#ebd3a8] transition-[width] duration-300 flex items-center pl-2"
              style={{ width: `${whiteBarPct}%` }}
            >
              {whiteBarPct >= 50 && (
                <span className="text-[10px] font-mono font-bold text-[#12151a] leading-none">
                  {formattedEval}
                </span>
              )}
            </div>
            <div
              className="h-full bg-[#191d24] transition-[width] duration-300 flex items-center justify-end pr-2"
              style={{ width: `${100 - whiteBarPct}%` }}
            >
              {whiteBarPct < 50 && (
                <span className="text-[10px] font-mono font-bold text-slate-200 leading-none">
                  {formattedEval}
                </span>
              )}
            </div>
            <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[#248277]/70" />
          </div>

          {/* Desktop Vertical Eval Bar */}
          <div
            aria-label={`Stockfish evaluation ${formattedEval}`}
            className="hidden sm:flex w-8 shrink-0 rounded-[3px] border border-[#323a46] bg-[#101318] overflow-hidden flex-col relative select-none"
          >
            <div
              className="w-full bg-[#191d24] transition-[height] duration-300 flex items-start justify-center pt-1.5"
              style={{ height: `${100 - whiteBarPct}%` }}
            >
              {whiteBarPct < 50 && (
                <span className="text-[10px] font-mono font-bold text-slate-200 leading-none">
                  {formattedEval}
                </span>
              )}
            </div>
            <div
              className="w-full bg-[#ebd3a8] transition-[height] duration-300 flex items-end justify-center pb-1.5"
              style={{ height: `${whiteBarPct}%` }}
            >
              {whiteBarPct >= 50 && (
                <span className="text-[10px] font-mono font-bold text-[#12151a] leading-none">
                  {formattedEval}
                </span>
              )}
            </div>
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#248277]/60" />
          </div>

          {/* Interactive Board */}
          <div className="flex-1 w-full max-w-[560px] mx-auto">
            <Chessboard
              fen={currentFen}
              flipped={flipped}
              theme={boardTheme}
              lastMove={lastMove}
              suggestedMoveArrow={bestMoveArrow}
              interactive={true}
              onMoveAttempt={(from, to, san) => handlePlayMove(from, to, san)}
            />
          </div>
        </div>

        {/* Right: Stockfish 3-Line Evaluation + Move List + Controls */}
        <div className="klassy-card lg:col-span-5 flex flex-col rounded-lg border border-[#272e39] bg-[#191d24] overflow-hidden">
          {/* Stockfish Engine Header */}
          <div className="px-3.5 py-2.5 border-b border-[#272e39] bg-[#161a21] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-teal-400" />
              <span className="text-xs font-semibold text-slate-100">Stockfish 19 NNUE</span>
              {evalResult && engineEnabled && (
                <span className="text-[11px] font-mono text-slate-400">
                  depth {evalResult.depth}
                </span>
              )}
              {isEvaluating && engineEnabled && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Number of engine lines"
                value={multiPvCount}
                onChange={(e) => setMultiPvCount(Number(e.target.value))}
                className="rounded border border-[#272e39] bg-[#101318] px-1.5 py-0.5 text-[11px] text-slate-200 outline-none"
              >
                <option value={2}>2 lines</option>
                <option value={3}>3 lines</option>
              </select>
              <button
                type="button"
                onClick={() => setEngineEnabled((v) => !v)}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                  engineEnabled
                    ? 'bg-[#248277] text-white'
                    : 'bg-[#212731] text-slate-400 border border-[#272e39]'
                }`}
              >
                {engineEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          {/* MultiPV Engine Lines (2-3 Lines) */}
          <div className="divide-y divide-[#212731] bg-[#101318] border-b border-[#272e39]">
            {!engineEnabled ? (
              <div className="px-3.5 py-3 text-xs text-slate-500">
                Engine evaluation paused. Toggle ON to see top Stockfish lines.
              </div>
            ) : evalResult && evalResult.candidates.length > 0 ? (
              evalResult.candidates.slice(0, multiPvCount).map((line, idx) => {
                const scoreText = formatEvalScore(line.scoreCp, line.mate);
                const isWhiteBetter = line.scoreCp >= 0;
                return (
                  <button
                    key={`${line.uci}-${idx}`}
                    type="button"
                    onClick={() => handlePlayEngineLineMove(line.uci, line.san)}
                    title={`Click to play ${line.san}`}
                    className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[#191d24] transition-colors cursor-pointer"
                  >
                    <span
                      className={`px-1.5 py-0.5 rounded-xs font-mono text-[11px] font-bold shrink-0 min-w-[46px] text-center ${
                        isWhiteBetter
                          ? 'bg-[#ebd3a8] text-[#12151a]'
                          : 'bg-[#212731] text-slate-200 border border-[#323a46]'
                      }`}
                    >
                      {scoreText}
                    </span>
                    <span className="font-mono text-xs text-slate-200 truncate flex-1">
                      <strong className="text-teal-400">{line.pvSan[0] || line.san}</strong>
                      {line.pvSan.length > 1 ? ` ${line.pvSan.slice(1, 7).join(' ')}` : ''}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="px-3.5 py-3 text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
                <span>Calculating top {multiPvCount} lines...</span>
              </div>
            )}
          </div>

          {/* Two-Column Move List */}
          <div className="h-56 overflow-y-auto bg-[#12151a] border-b border-[#272e39]">
            {movePairs.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 text-xs text-slate-500">
                <p className="text-slate-400 font-medium">No moves played yet</p>
                <p className="mt-1">Play on the board, click a Stockfish line above, or import a game below.</p>
              </div>
            ) : (
              <div className="divide-y divide-[#191d24] font-mono text-xs">
                {movePairs.map((pair) => (
                  <div key={pair.moveNumber} className="grid grid-cols-12 items-center">
                    <span className="col-span-2 px-2.5 py-1.5 text-[11px] text-slate-500 bg-[#161a21] border-r border-[#212731]">
                      {pair.moveNumber}
                    </span>
                    {pair.white ? (
                      <button
                        type="button"
                        onClick={() => setCurrentPly(pair.white!.ply)}
                        className={`col-span-5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                          currentPly === pair.white.ply
                            ? 'bg-[#2a9d8f]/20 text-slate-100 font-bold'
                            : 'text-slate-200 hover:bg-[#212731]'
                        }`}
                      >
                        {pair.white.san}
                      </button>
                    ) : (
                      <span className="col-span-5" />
                    )}
                    {pair.black ? (
                      <button
                        type="button"
                        onClick={() => setCurrentPly(pair.black!.ply)}
                        className={`col-span-5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
                          currentPly === pair.black.ply
                            ? 'bg-[#2a9d8f]/20 text-slate-100 font-bold'
                            : 'text-slate-400 hover:bg-[#212731] hover:text-slate-100'
                        }`}
                      >
                        {pair.black.san}
                      </button>
                    ) : (
                      <span className="col-span-5" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Step Controls */}
          <div className="grid grid-cols-4 divide-x divide-[#272e39] bg-[#191d24]">
            <button
              type="button"
              onClick={() => setCurrentPly(0)}
              disabled={currentPly === 0}
              className="min-h-[44px] sm:min-h-0 sm:py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Start position"
            >
              <ChevronsLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPly((p) => Math.max(0, p - 1))}
              disabled={currentPly === 0}
              className="min-h-[44px] sm:min-h-0 sm:py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Previous move"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPly((p) => Math.min(moves.length, p + 1))}
              disabled={currentPly >= moves.length}
              className="min-h-[44px] sm:min-h-0 sm:py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Next move"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentPly(moves.length)}
              disabled={currentPly >= moves.length}
              className="min-h-[44px] sm:min-h-0 sm:py-2.5 flex items-center justify-center text-slate-400 hover:bg-[#212731] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Final move"
            >
              <ChevronsRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Below Board: Game Import & Analysis Options (PGN, FEN, Screenshot, Video) */}
      <section
        aria-label="Import game or position for analysis"
        className="rounded border border-[#272e39] bg-[#191d24] overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#272e39] bg-[#161a21]">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Analyze Your Game or Position
          </h2>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'pgn', label: 'PGN / Moves', icon: FileText },
                { id: 'screenshot', label: 'Screenshot', icon: Camera },
                { id: 'video', label: 'Video', icon: Video },
                { id: 'fen', label: 'FEN Position', icon: Hash },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = importMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setImportMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer border ${
                    active
                      ? 'bg-[#212731] text-slate-100 border-[#2a9d8f]'
                      : 'bg-transparent text-slate-400 border-transparent hover:bg-[#212731] hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-teal-400" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4">
          {importMode === 'pgn' && (
            <div className="space-y-3">
              <textarea
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                rows={4}
                placeholder="Paste PGN or move list here (e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6)..."
                className="w-full rounded border border-[#272e39] bg-[#101318] p-3 font-mono text-xs text-slate-200 outline-none placeholder:text-slate-500 focus:border-[#2a9d8f]"
              />
              {pgnError && (
                <div className="flex items-center gap-2 text-xs text-[#f87171]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{pgnError}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadPgnIntoBoard(pgnInput, false)}
                  className="inline-flex items-center gap-1.5 rounded bg-[#248277] hover:bg-[#2b9a8d] px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Load on Analysis Board</span>
                </button>
                <button
                  type="button"
                  onClick={() => loadPgnIntoBoard(pgnInput, true)}
                  className="inline-flex items-center gap-1.5 rounded bg-[#248277] hover:bg-[#2b9a8d] px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>Run Full Accuracy & Blunder Report</span>
                </button>
              </div>
            </div>
          )}

          {importMode === 'screenshot' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Upload a screenshot (PNG or JPG) of any chess board. The position will be recognized and loaded directly onto the Stockfish analysis board above.
              </p>
              <input
                ref={screenshotInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg"
                onChange={handleScreenshotUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={screenshotLoading}
                onClick={() => screenshotInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded border border-[#2a9d8f] bg-[#212731] hover:bg-[#2f3742] px-4 py-2.5 text-xs font-semibold text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
              >
                {screenshotLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-teal-400" />
                ) : (
                  <Upload className="h-4 w-4 text-teal-400" />
                )}
                <span>{screenshotLoading ? 'Reading board screenshot...' : 'Upload Chess Screenshot'}</span>
              </button>
              {screenshotError && (
                <div className="flex items-center gap-2 text-xs text-[#f87171]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{screenshotError}</span>
                </div>
              )}
              {screenshotNote && (
                <div className="text-xs text-teal-400">{screenshotNote}</div>
              )}
            </div>
          )}

          {importMode === 'video' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Upload a short chess game video (MP4, WebM, MOV) or paste a video link to convert the moves to PGN and analyze them with Stockfish.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                  onChange={handleVideoFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={videoLoading}
                  onClick={() => videoInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded border border-[#2a9d8f] bg-[#212731] hover:bg-[#2f3742] px-4 py-2 text-xs font-semibold text-slate-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {videoLoading ? <Loader2 className="h-4 w-4 animate-spin text-teal-400" /> : <Upload className="h-4 w-4 text-teal-400" />}
                  <span>Upload Video File</span>
                </button>
                <div className="flex flex-1 gap-2">
                  <div className="relative flex-1">
                    <Link2 className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                    <input
                      type="url"
                      value={videoUrlInput}
                      onChange={(e) => setVideoUrlInput(e.target.value)}
                      placeholder="Or paste chess video URL..."
                      className="w-full rounded border border-[#272e39] bg-[#101318] py-2 pl-8 pr-3 text-xs text-slate-200 outline-none placeholder:text-slate-500 focus:border-[#2a9d8f]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={videoLoading}
                    onClick={handleVideoUrlAnalyze}
                    className="rounded bg-[#248277] hover:bg-[#2b9a8d] px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Analyze URL
                  </button>
                </div>
              </div>
              {videoProgress && videoLoading && (
                <div className="text-xs text-teal-400">
                  {videoProgress.message} ({videoProgress.percent}%)
                </div>
              )}
              {videoError && (
                <div className="flex items-center gap-2 text-xs text-[#f87171]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{videoError}</span>
                </div>
              )}
              {videoNote && <div className="text-xs text-teal-400">{videoNote}</div>}
            </div>
          )}

          {importMode === 'fen' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={fenInput}
                  onChange={(e) => setFenInput(e.target.value)}
                  placeholder="Paste FEN string (e.g. r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3)"
                  className="flex-1 rounded border border-[#272e39] bg-[#101318] px-3 py-2 font-mono text-xs text-slate-200 outline-none placeholder:text-slate-500 focus:border-[#2a9d8f]"
                />
                <button
                  type="button"
                  onClick={handleLoadFen}
                  className="rounded bg-[#248277] hover:bg-[#2b9a8d] px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0"
                >
                  Load FEN
                </button>
              </div>
              {fenError && (
                <div className="flex items-center gap-2 text-xs text-[#f87171]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{fenError}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Full PGN Move-by-Move Classification Report (when user runs full report) */}
      {activeFullPgn && (
        <div className="rounded border border-[#272e39] bg-[#191d24] p-3">
          <PgnAnalysisPanel
            boardTheme={boardTheme}
            initialPgn={activeFullPgn}
            autoAnalyzeKey={autoAnalyzeKey}
            onGoBackHome={() => setActiveFullPgn(null)}
          />
        </div>
      )}
    </div>
  );
};
