import React, { useState, useRef, useEffect } from 'react';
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
} from 'lucide-react';
import { ParsedPgnGame, parsePgnGame } from '../utils/pgnParser';
import {
  analyzeMovesWithClassification,
  ClassifiedMoveResult,
  MoveClassification,
  MoveToClassifyInput,
} from '../utils/moveClassifier';
import {
  buildFullGameAnalysisReport,
  FullGameAnalysisReport,
} from '../utils/gameAnalysisReport';
import {
  MoveClassificationBadge,
  MoveClassificationSummaryTable,
} from './MoveClassificationSummaryTable';
import { CoachFeedbackCard } from './CoachFeedbackCard';

export interface PgnBoardSyncPayload {
  fen: string;
  lastMove: { from: string; to: string } | null;
  classification: MoveClassification | null;
  suggestedArrow: { from: string; to: string } | null;
}

interface PgnAnalysisPanelProps {
  onSyncBoard: (payload: PgnBoardSyncPayload) => void;
}

export const PgnAnalysisPanel: React.FC<PgnAnalysisPanelProps> = ({ onSyncBoard }) => {
  const [pgnText, setPgnText] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [importedGame, setImportedGame] = useState<ParsedPgnGame | null>(null);
  const [currentPly, setCurrentPly] = useState<number>(0);

  const [report, setReport] = useState<FullGameAnalysisReport | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Sync chessboard whenever currentPly, importedGame, or report updates
  useEffect(() => {
    if (!importedGame) return;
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

  const handleImportPgn = (sourceText?: string) => {
    const raw = (sourceText ?? pgnText).trim();
    abortRef.current?.abort();
    setParseError(null);
    setAnalysisError(null);
    setReport(null);
    setIsAnalyzing(false);
    setProgress(null);

    const parsed = parsePgnGame(raw);
    if (parsed.ok === false) {
      setParseError(parsed.error);
      return;
    }

    setImportedGame(parsed.game);
    setCurrentPly(0);
  };

  const handleUploadPgnFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setPgnText(content);
      handleImportPgn(content);
    };
    reader.onerror = () => {
      setParseError('Could not read the uploaded .pgn file.');
    };
    reader.readAsText(file);
  };

  const handleAnalyzeEntireGame = async () => {
    if (!importedGame || isAnalyzing) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsAnalyzing(true);
    setAnalysisError(null);
    setProgress({ completed: 0, total: importedGame.moves.length });

    const inputs: MoveToClassifyInput[] = importedGame.moves.map((m) => ({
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

    try {
      const result = await analyzeMovesWithClassification(inputs, {
        signal: controller.signal,
        enableBookMoves: true,
        onProgress: (completed, total) => {
          if (!controller.signal.aborted) {
            setProgress({ completed, total });
          }
        },
      });
      if (!controller.signal.aborted) {
        const fullReport = buildFullGameAnalysisReport(importedGame, result.moves);
        setReport(fullReport);
        if (currentPly === 0 && importedGame.moves.length > 0) {
          setCurrentPly(1);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setAnalysisError(
          err instanceof Error ? err.message : 'Failed to analyze the imported PGN game.'
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleClearImport = () => {
    abortRef.current?.abort();
    setImportedGame(null);
    setReport(null);
    setCurrentPly(0);
    setParseError(null);
    setAnalysisError(null);
    setIsAnalyzing(false);
    setProgress(null);
  };

  const activeMove = importedGame && currentPly > 0 ? importedGame.moves[currentPly - 1] : null;
  const activeClassified = report && currentPly > 0 ? report.moves[currentPly - 1] : null;

  return (
    <div id="pgn-analysis-panel" className="space-y-4 animate-fadeIn">
      {/* PGN Paste & File Upload Card */}
      <div className="rounded-2xl border border-zinc-800 bg-[#131621] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <h4 className="text-sm font-black text-zinc-100">Import PGN / Analyze Game</h4>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              id="input-upload-pgn-file"
              type="file"
              accept=".pgn,text/plain"
              onChange={handleUploadPgnFile}
              className="hidden"
            />
            <button
              id="btn-upload-pgn-file"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-1.5 text-xs font-bold text-cyan-200 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload .pgn File</span>
            </button>
            {importedGame && (
              <button
                type="button"
                onClick={handleClearImport}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        <textarea
          id="textarea-pgn-import"
          value={pgnText}
          onChange={(e) => setPgnText(e.target.value)}
          rows={4}
          placeholder={`Paste full PGN here (headers + moves), e.g.\n[Event "Casual Game"]\n[White "Player 1"]\n[Black "Player 2"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...`}
          className="w-full rounded-xl border border-zinc-800 bg-black/40 p-3 font-mono text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-import-pgn"
            type="button"
            onClick={() => handleImportPgn()}
            disabled={!pgnText.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 px-4 py-2 text-xs font-black text-zinc-950 cursor-pointer transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Import PGN</span>
          </button>

          {importedGame && (
            <button
              id="btn-analyze-entire-pgn"
              type="button"
              onClick={handleAnalyzeEntireGame}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 disabled:opacity-50 px-4 py-2 text-xs font-black text-zinc-950 shadow-md cursor-pointer transition-all"
            >
              {isAnalyzing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isAnalyzing && progress
                  ? `Analyzing (${progress.completed}/${progress.total})...`
                  : 'ANALYZE ENTIRE GAME'}
              </span>
            </button>
          )}
        </div>

        {parseError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}
        {analysisError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{analysisError}</span>
          </div>
        )}
      </div>

      {/* Imported Game Metadata & Navigation */}
      {importedGame && (
        <div className="rounded-2xl border border-zinc-800 bg-[#131621] p-4 space-y-3">
          {/* PGN Metadata Grid */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
            <div>
              <h4 className="text-sm font-black text-zinc-100">
                {importedGame.headers.White || 'White'}
                {importedGame.headers.WhiteElo ? ` (${importedGame.headers.WhiteElo})` : ''} vs{' '}
                {importedGame.headers.Black || 'Black'}
                {importedGame.headers.BlackElo ? ` (${importedGame.headers.BlackElo})` : ''}
              </h4>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                {importedGame.headers.Event && <span>Event: {importedGame.headers.Event}</span>}
                {importedGame.headers.Site && <span>Site: {importedGame.headers.Site}</span>}
                {importedGame.headers.Date && <span>Date: {importedGame.headers.Date}</span>}
                {importedGame.headers.Round && <span>Round: {importedGame.headers.Round}</span>}
                {importedGame.headers.TimeControl && (
                  <span>Time: {importedGame.headers.TimeControl}</span>
                )}
                {importedGame.headers.Termination && (
                  <span>Termination: {importedGame.headers.Termination}</span>
                )}
              </div>
            </div>
            <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-black text-amber-300">
              {importedGame.result}
            </span>
          </div>

          {/* Navigation Controls: First / Prev / Next / Last */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                id="btn-pgn-first"
                type="button"
                disabled={currentPly === 0}
                onClick={() => setCurrentPly(0)}
                title="First move"
                className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 p-2 text-zinc-200 cursor-pointer"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                id="btn-pgn-prev"
                type="button"
                disabled={currentPly === 0}
                onClick={() => setCurrentPly((p) => Math.max(0, p - 1))}
                title="Previous move"
                className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 p-2 text-zinc-200 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono text-xs font-bold text-zinc-300">
                Ply {currentPly} / {importedGame.moves.length}
              </span>
              <button
                id="btn-pgn-next"
                type="button"
                disabled={currentPly >= importedGame.moves.length}
                onClick={() => setCurrentPly((p) => Math.min(importedGame.moves.length, p + 1))}
                title="Next move"
                className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 p-2 text-zinc-200 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                id="btn-pgn-last"
                type="button"
                disabled={currentPly >= importedGame.moves.length}
                onClick={() => setCurrentPly(importedGame.moves.length)}
                title="Last move"
                className="rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 p-2 text-zinc-200 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeMove && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-bold text-cyan-300">
                  {activeMove.moveNumber}
                  {activeMove.color === 'b' ? '...' : '.'} {activeMove.san}
                </span>
                {activeClassified && (
                  <MoveClassificationBadge classification={activeClassified.classification} compact />
                )}
              </div>
            )}
          </div>

          {/* Interactive Move Notation List */}
          <div className="max-h-36 overflow-y-auto rounded-xl border border-zinc-800 bg-black/30 p-2.5 flex flex-wrap gap-1.5 text-xs">
            {importedGame.moves.map((m, idx) => {
              const isSelected = currentPly === idx + 1;
              const classified = report?.moves[idx];
              return (
                <button
                  key={m.ply}
                  type="button"
                  onClick={() => setCurrentPly(idx + 1)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500 text-zinc-950 font-black'
                      : 'bg-zinc-900/90 text-zinc-200 hover:bg-zinc-800 border border-zinc-800'
                  }`}
                >
                  {m.color === 'w' && (
                    <span className={isSelected ? 'text-zinc-900' : 'text-zinc-500'}>
                      {m.moveNumber}.
                    </span>
                  )}
                  <span>{m.san}</span>
                  {classified && (
                    <span className="text-[9px] font-bold opacity-85">
                      {classified.classification === 'brilliant'
                        ? '!!'
                        : classified.classification === 'great'
                        ? '!'
                        : classified.classification === 'blunder'
                        ? '??'
                        : classified.classification === 'mistake'
                        ? '?'
                        : classified.classification === 'inaccuracy'
                        ? '?!'
                        : ''}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* PGN Comments / Variations for Active Move */}
          {activeMove && (activeMove.comment || activeMove.variations) && (
            <div className="rounded-xl border border-zinc-800 bg-black/25 p-2.5 text-xs space-y-1">
              {activeMove.comment && (
                <p className="text-zinc-300">
                  <span className="font-bold text-amber-300">PGN Note: </span>
                  {activeMove.comment}
                </p>
              )}
              {activeMove.variations && activeMove.variations.length > 0 && (
                <p className="font-mono text-[11px] text-cyan-300">
                  <span className="font-sans font-bold text-zinc-400">Variation: </span>
                  ({activeMove.variations.join(') (')})
                </p>
              )}
            </div>
          )}

          {/* Active Move Coach Explanation */}
          {activeClassified && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
                <span className="font-semibold text-amber-200">
                  {activeClassified.movementDetails.summaryText}
                </span>
                <span className="font-mono text-[11px] text-cyan-300">
                  Eval: {activeClassified.evalBeforeLabel} → {activeClassified.evalAfterLabel}
                  {activeClassified.evalLossCp > 0
                    ? ` (CPL: ${activeClassified.evalLossCp})`
                    : ''}
                </span>
              </div>
              <CoachFeedbackCard classified={activeClassified} />
            </div>
          )}
        </div>
      )}

      {/* Full Engine Analysis Report */}
      {report && (
        <div className="space-y-4">
          {/* Game Summary Banner */}
          <div className="rounded-2xl border border-amber-500/35 bg-[#131621] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-400" />
                <h4 className="text-sm font-black text-zinc-100">Game Summary</h4>
              </div>
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                {report.winnerLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl border border-zinc-800 bg-black/30 p-2.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">White Accuracy</div>
                <div className="font-mono text-lg font-black text-emerald-300">
                  {report.whiteAccuracy}%
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/30 p-2.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Black Accuracy</div>
                <div className="font-mono text-lg font-black text-cyan-300">
                  {report.blackAccuracy}%
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/30 p-2.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Total Moves</div>
                <div className="font-mono text-lg font-black text-zinc-100">
                  {report.totalFullMoves}
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/30 p-2.5">
                <div className="text-[10px] font-bold uppercase text-zinc-400">Opening</div>
                <div className="text-xs font-bold text-amber-300 line-clamp-2">
                  {report.openingName}
                </div>
              </div>
            </div>

            {/* Critical Turning Points */}
            {report.turningPoints.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Target className="w-3.5 h-3.5" />
                  <span>Critical Turning Points</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {report.turningPoints.map((tp) => (
                    <button
                      key={tp.ply}
                      type="button"
                      onClick={() => setCurrentPly(tp.ply)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:border-amber-400/60 px-2.5 py-1 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      <span className="font-mono font-bold text-amber-300">
                        {tp.moveNumber}
                        {tp.color === 'b' ? '...' : '.'}
                        {tp.san}
                      </span>
                      <span className="font-mono text-zinc-400">
                        ({tp.evalBeforeLabel} → {tp.evalAfterLabel})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Dual Classification Summary Tables */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <MoveClassificationSummaryTable
              summary={report.whiteSummary}
              compact
              title={`${report.whiteName} (White)`}
              subtitle={`Accuracy: ${report.whiteAccuracy}%`}
            />
            <MoveClassificationSummaryTable
              summary={report.blackSummary}
              compact
              title={`${report.blackName} (Black)`}
              subtitle={`Accuracy: ${report.blackAccuracy}%`}
            />
          </div>

          {/* Structured Game Review */}
          <div className="rounded-2xl border border-zinc-800 bg-[#131621] p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 border-b border-zinc-800 pb-2">
              <BookOpen className="w-4 h-4 text-cyan-400" />
              <h4 className="text-sm font-black text-zinc-100">Coach Game Review</h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-zinc-800 bg-black/25 p-3">
                <div className="font-bold text-amber-300 mb-1">Opening Performance</div>
                <p className="text-zinc-300 leading-relaxed">{report.review.openingPerformance}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/25 p-3">
                <div className="font-bold text-cyan-300 mb-1">Middlegame Strategy</div>
                <p className="text-zinc-300 leading-relaxed">{report.review.middlegameStrategy}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/25 p-3">
                <div className="font-bold text-emerald-300 mb-1">Tactical Opportunities</div>
                <p className="text-zinc-300 leading-relaxed">{report.review.tacticalOpportunities}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/25 p-3">
                <div className="font-bold text-rose-300 mb-1">Missed Combinations</div>
                <p className="text-zinc-300 leading-relaxed">{report.review.missedCombinations}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/25 p-3">
                <div className="font-bold text-yellow-300 mb-1">Positional Mistakes</div>
                <p className="text-zinc-300 leading-relaxed">{report.review.positionalMistakes}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-black/25 p-3">
                <div className="font-bold text-purple-300 mb-1">Endgame Technique</div>
                <p className="text-zinc-300 leading-relaxed">{report.review.endgameTechnique}</p>
              </div>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
              <div className="font-bold text-amber-200 mb-1">Decisive Moments</div>
              <p className="text-zinc-200 leading-relaxed">{report.review.decisiveMoments}</p>
            </div>
          </div>

          {/* Move-by-Move Analysis Table */}
          <div className="rounded-2xl border border-zinc-800 bg-[#131621] p-4 space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
              Move-by-Move Analysis ({report.moves.length} half-moves)
            </h4>
            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {report.moves.map((m, idx) => {
                const isSelected = currentPly === idx + 1;
                return (
                  <button
                    key={m.ply}
                    type="button"
                    onClick={() => setCurrentPly(idx + 1)}
                    className={`w-full rounded-xl border p-2.5 text-left text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-cyan-400/70 bg-cyan-950/35'
                        : 'border-zinc-800 bg-[#0f121a] hover:border-zinc-600'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-cyan-300">
                          {m.moveNumber}
                          {m.color === 'b' ? '...' : '.'} {m.san}
                        </span>
                        <span className="text-[10px] font-semibold text-zinc-400">
                          {m.color === 'w' ? report.whiteName : report.blackName}
                        </span>
                        <MoveClassificationBadge classification={m.classification} compact />
                        {m.bestMoveSan && m.bestMoveSan !== m.san && (
                          <span className="font-mono text-[10px] text-teal-300">
                            Best: {m.bestMoveSan}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-zinc-400">
                        {m.evalBeforeLabel} → {m.evalAfterLabel}
                        {m.evalLossCp > 0 ? ` (-${(m.evalLossCp / 100).toFixed(2)})` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-300 line-clamp-2">
                      {m.coachFeedback.playedExplanation}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
