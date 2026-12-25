import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Chess, Square, PieceSymbol, Color } from 'chess.js';
import {
  Cpu,
  RotateCcw,
  Repeat,
  Trash2,
  X,
  Play,
  ChevronLeft,
  ChevronRight,
  Zap,
  Check,
  Flame,
  Globe,
  Copy,
  Sliders,
  Compass,
  Swords,
  Layers,
  Award,
  Move,
  MousePointer,
  BookOpen,
  Sparkles,
  Star,
  Eye,
  EyeOff,
  TrendingUp,
  Gauge,
  Shield,
  ArrowRight,
  Info,
  Lock,
  Unlock,
  Undo2,
  Puzzle,
  Flag,
  Clock3,
  User,
  Users,
  Home,
  Camera,
  Video,
  Link2,
  ExternalLink,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { ChessPiece } from './ChessPiece';
import { Chessboard } from './Chessboard';
import { boardThemes, BoardTheme } from '../utils/boardThemes';
import { chessAudio } from '../utils/sound';
import {
  analyzePositionStockfish18,
  getStockfish18Move,
  prepareStockfish,
  getEloForLevel,
  EngineAnalysisResult,
  MoveExplanationItem,
  explainPlayedMove,
} from '../utils/stockfishService';
import {
  analyzeMovesWithClassification,
  ClassifiedMoveResult,
  MoveClassificationSummary,
  MoveToClassifyInput,
} from '../utils/moveClassifier';
import {
  MoveClassificationBadge,
  MoveClassificationSummaryTable,
} from './MoveClassificationSummaryTable';
import { CoachFeedbackCard } from './CoachFeedbackCard';
import {
  analyzeChessScreenshot,
  ScreenshotAnalysisResponse,
  validateChessFen,
} from '../utils/screenshotAnalyzer';
import {
  analyzeChessVideoToPgn,
  analyzeChessVideoUrlToPgn,
  VideoAnalysisProgress,
  VideoToPgnResponse,
} from '../utils/videoAnalyzer';
import {
  DraggablePieceInfo,
  isLegalPromotionMove,
  useChessboardDrag,
} from '../utils/boardDrag';
import {
  PlatformType,
  getOpeningStatsForPosition,
} from '../data/openingExplorerData';
import {
  identifyOpeningAndVariation,
  IdentifiedOpening,
} from '../utils/openingIdentifier';
import { OpeningPuzzlesSection } from './OpeningPuzzlesSection';
import { SoloChessSection } from './SoloChessSection';
import { CelebrationOverlay } from './CelebrationOverlay';
import { PgnAnalysisPanel, PgnBoardSyncPayload } from './PgnAnalysisPanel';
import { TimeControlPicker } from './TimeControlPicker';
import { formatClock, getTimeControl, TIME_CONTROLS, TimeControl } from '../types/timeControl';

interface PracticeModeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEngineGameCompleted?: (result: 'win' | 'loss' | 'draw') => void;
  onPracticeActivity?: () => void;
  boardTheme?: string;
  onOpenChatAiWithFen?: (fen: string) => void;
  initialOpeningId?: string;
  initialVariationId?: string;
  username?: string;
}

type PracticeTab = 'home' | 'editor' | 'explorer' | 'play_engine' | 'puzzles' | 'solo';
type EngineSetupStep = 'entry' | 'time' | 'level';
type EngineGameMove = { san: string; from: string; to: string };
type PuzzleMoveFeedback = { from: Square; to: Square; result: 'correct' | 'wrong' };
type CompletedGameReview = {
  moves: EngineGameMove[];
  fens: string[];
  explanations: (MoveExplanationItem | null)[];
  playerColor: Color;
};

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

// Helper: Safely parses any FEN string into an 8x8 piece grid (handles empty board & partial boards)
function fenToMatrix(fen: string): ({ type: PieceSymbol; color: Color } | null)[][] {
  const matrix: ({ type: PieceSymbol; color: Color } | null)[][] = Array(8)
    .fill(null)
    .map(() => Array(8).fill(null));

  try {
    const boardPart = fen.trim().split(' ')[0] || '';
    const rows = boardPart.split('/');

    for (let r = 0; r < Math.min(8, rows.length); r++) {
      let c = 0;
      for (const char of rows[r]) {
        if (c >= 8) break;
        if (char >= '1' && char <= '8') {
          c += parseInt(char, 10);
        } else {
          const color: Color = char === char.toUpperCase() ? 'w' : 'b';
          const type = char.toLowerCase() as PieceSymbol;
          matrix[r][c] = { type, color };
          c++;
        }
      }
    }
  } catch {
    // fallback
  }

  return matrix;
}

// Helper: Converts an 8x8 piece grid into a standard FEN string
function matrixToFen(
  matrix: ({ type: PieceSymbol; color: Color } | null)[][],
  turn: Color = 'w',
  castling: string = '-'
): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let emptyCount = 0;
    let rowStr = '';
    for (let c = 0; c < 8; c++) {
      const piece = matrix[r][c];
      if (!piece) {
        emptyCount++;
      } else {
        if (emptyCount > 0) {
          rowStr += emptyCount;
          emptyCount = 0;
        }
        const symbol = piece.color === 'w' ? piece.type.toUpperCase() : piece.type.toLowerCase();
        rowStr += symbol;
      }
    }
    if (emptyCount > 0) {
      rowStr += emptyCount;
    }
    rows.push(rowStr);
  }
  return `${rows.join('/')} ${turn} ${castling} - 0 1`;
}

// Convert chess square (e.g. 'e4') to 0-indexed column and row in an 8x8 grid
const getGridCoords = (sq: Square, flipped: boolean) => {
  const fileIndex = sq.charCodeAt(0) - 97;
  const rankIndex = 8 - parseInt(sq[1], 10);
  return {
    col: flipped ? 7 - fileIndex : fileIndex,
    row: flipped ? 7 - rankIndex : rankIndex,
  };
};

// Returns castling rook movement if a move is kingside or queenside castle
const getCastlingRookMove = (
  piece: { type: string; color: Color },
  from: Square,
  to: Square
): { from: Square; to: Square } | null => {
  if (piece.type.toLowerCase() !== 'k') return null;
  if (from === 'e1' && to === 'g1') return { from: 'h1', to: 'f1' };
  if (from === 'e1' && to === 'c1') return { from: 'a1', to: 'd1' };
  if (from === 'e8' && to === 'g8') return { from: 'h8', to: 'f8' };
  if (from === 'e8' && to === 'c8') return { from: 'a8', to: 'd8' };
  return null;
};

interface EnginePieceAnimationState {
  piece: { type: PieceSymbol; color: Color };
  from: Square;
  to: Square;
  isMoving: boolean;
  secondaryPiece?: {
    piece: { type: PieceSymbol; color: Color };
    from: Square;
    to: Square;
  };
}

export const PracticeModeModal: React.FC<PracticeModeModalProps> = ({
  isOpen,
  onClose,
  onEngineGameCompleted,
  onPracticeActivity,
  boardTheme = 'maple',
  onOpenChatAiWithFen,
  initialOpeningId,
  initialVariationId,
  username,
}) => {
  // Current active sub-mode (starts at Practice Home Screen with all options)
  const [activeTab, setActiveTab] = useState<PracticeTab>('home');
  const [puzzleMoveFeedback, setPuzzleMoveFeedback] = useState<PuzzleMoveFeedback | null>(null);
  const [isPuzzleInteractionLocked, setIsPuzzleInteractionLocked] = useState(false);
  const [isPuzzleActive, setIsPuzzleActive] = useState(false);

  // Callback ref for puzzles move attempt
  const onPuzzleMoveAttemptRef = useRef<((san: string, nextFen: string, from?: Square, to?: Square) => void) | null>(null);

  // Board FEN state (defaults to standard starting position)
  const [boardFen, setBoardFen] = useState<string>(START_FEN);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);

  // Board Editor states
  // 'move' means interactive play mode: user can click and move pieces on the board!
  // Any piece code (e.g. 'wQ', 'bP') or 'trash' means placement brush mode.
  const [selectedTool, setSelectedTool] = useState<string>('move');
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [engineAnalysis, setEngineAnalysis] = useState<EngineAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [customFenInput, setCustomFenInput] = useState<string>(START_FEN);
  const [copiedFen, setCopiedFen] = useState<boolean>(false);

  // Analysis Mode states: locks editing tools and makes board strictly playable for moves & engine suggestions
  const [isAnalysisMode, setIsAnalysisMode] = useState<boolean>(false);
  const [editorSubMode, setEditorSubMode] = useState<'editor' | 'analysis' | 'pgn' | 'video'>('editor');
  const [videoImportedPgn, setVideoImportedPgn] = useState<string | null>(null);
  const [videoAutoAnalyzeKey, setVideoAutoAnalyzeKey] = useState<number>(0);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const [isAnalyzingVideo, setIsAnalyzingVideo] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<VideoAnalysisProgress | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoResult, setVideoResult] = useState<VideoToPgnResponse | null>(null);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [videoLinkInput, setVideoLinkInput] = useState<string>('');
  const analysisRequestIdRef = useRef<number>(0);
  const [pgnBoardHighlight, setPgnBoardHighlight] = useState<{
    lastMove: { from: string; to: string } | null;
    suggestedArrow: { from: string; to: string } | null;
  }>({ lastMove: null, suggestedArrow: null });
  const [analyzedBaseFen, setAnalyzedBaseFen] = useState<string | null>(null);
  const [analysisMoveHistory, setAnalysisMoveHistory] = useState<string[]>([]);
  const [analysisFenHistory, setAnalysisFenHistory] = useState<string[]>([]);

  // Opening Explorer states
  const [explorerPlatform, setExplorerPlatform] = useState<PlatformType>('chess.com');
  const [explorerMoveHistory, setExplorerMoveHistory] = useState<string[]>([]);
  const [explorerFenHistory, setExplorerFenHistory] = useState<string[]>([START_FEN]);
  const [showPopularMoveOnBoard, setShowPopularMoveOnBoard] = useState<boolean>(true);

  // Engine Level Selection (Levels 1 to 18)
  const [engineLevel, setEngineLevel] = useState<number>(18);
  const [previewFen, setPreviewFen] = useState<string | null>(null);
  const [activeExplanationIndex, setActiveExplanationIndex] = useState<number | null>(null);
  const [completedGameReview, setCompletedGameReview] = useState<CompletedGameReview | null>(null);
  const [isCompletedGameReviewOpen, setIsCompletedGameReviewOpen] = useState<boolean>(false);
  const [reviewPlyIndex, setReviewPlyIndex] = useState<number>(0);
  const [reviewPositionAnalysis, setReviewPositionAnalysis] = useState<EngineAnalysisResult | null>(null);
  const [isReviewAnalysisLoading, setIsReviewAnalysisLoading] = useState<boolean>(false);
  const [reviewAnalysisError, setReviewAnalysisError] = useState<string | null>(null);
  const [reviewClassifications, setReviewClassifications] = useState<ClassifiedMoveResult[]>([]);
  const [reviewClassificationSummary, setReviewClassificationSummary] = useState<MoveClassificationSummary | null>(null);
  const [isClassifyingGame, setIsClassifyingGame] = useState<boolean>(false);
  const [classificationProgress, setClassificationProgress] = useState<{ completed: number; total: number } | null>(null);
  const [classificationError, setClassificationError] = useState<string | null>(null);
  const reviewClassificationAbortRef = useRef<AbortController | null>(null);

  // Screenshot AI Analysis states (Analysis Board)
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const [isAnalyzingScreenshot, setIsAnalyzingScreenshot] = useState<boolean>(false);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [screenshotInfo, setScreenshotInfo] = useState<ScreenshotAnalysisResponse | null>(null);

  // Drag-and-drop board refs & pawn promotion picker state
  const practiceBoardRef = useRef<HTMLDivElement | null>(null);
  const engineBoardRef = useRef<HTMLDivElement | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: Color;
    tab: PracticeTab;
  } | null>(null);

  // Play Engine states
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [selectedEngineTimeControlId, setSelectedEngineTimeControlId] = useState('blitz-5-0');
  const [engineTimeControl, setEngineTimeControl] = useState<TimeControl | null>(null);
  // Play Engine wizard: entry -> time control -> engine level (+ colour) -> dedicated game board
  const [engineSetupStep, setEngineSetupStep] = useState<EngineSetupStep>('entry');
  const [engineGameStarted, setEngineGameStarted] = useState(false);
  const [drawNotice, setDrawNotice] = useState<string | null>(null);
  const [isDrawPending, setIsDrawPending] = useState(false);
  // The dedicated engine board replaces every other panel for as long as a game is on screen.
  const isEngineBoardFullscreen = activeTab === 'play_engine' && engineGameStarted && !isCompletedGameReviewOpen;
  const isEngineWizardActive = activeTab === 'play_engine' && !engineGameStarted && !isCompletedGameReviewOpen;
  const [engineClock, setEngineClock] = useState<{ w: number; b: number } | null>(null);
  const engineClockRef = useRef<{ w: number; b: number } | null>(null);
  const activeClockColorRef = useRef<Color>('w');
  const lastClockTickRef = useRef(Date.now());
  const [engineGameHistory, setEngineGameHistory] = useState<{ san: string; from: string; to: string }[]>([]);
  const [lastEngineMove, setLastEngineMove] = useState<{ from: Square; to: Square } | null>(null);
  const [isEngineThinking, setIsEngineThinking] = useState<boolean>(false);
  const [animatingEnginePiece, setAnimatingEnginePiece] = useState<EnginePieceAnimationState | null>(null);
  const engineSessionRef = useRef<number>(0);
  const [gameResult, setGameResult] = useState<'player' | 'engine' | 'draw' | null>(null);
  const [engineCelebrationDismissed, setEngineCelebrationDismissed] = useState<boolean>(false);
  const [didPlayerResign, setDidPlayerResign] = useState<boolean>(false);
  const [engineEvalBar, setEngineEvalBar] = useState<string>('0.00');

  useEffect(() => {
    if (!gameResult) {
      setEngineCelebrationDismissed(false);
      return;
    }
    onEngineGameCompleted?.(gameResult === 'player' ? 'win' : gameResult === 'engine' ? 'loss' : 'draw');
  }, [gameResult, onEngineGameCompleted]);

  const syncEngineClock = useCallback((): boolean => {
    if (!engineGameStarted || gameResult || !engineTimeControl || engineTimeControl.minutes === null || !engineClockRef.current) {
      return true;
    }
    const now = Date.now();
    const activeColor = activeClockColorRef.current;
    const elapsed = Math.max(0, now - lastClockTickRef.current);
    lastClockTickRef.current = now;
    engineClockRef.current = {
      ...engineClockRef.current,
      [activeColor]: Math.max(0, engineClockRef.current[activeColor] - elapsed),
    };
    setEngineClock(engineClockRef.current);
    if (engineClockRef.current[activeColor] === 0) {
      setGameResult(activeColor === playerColor ? 'engine' : 'player');
      return false;
    }
    return true;
  }, [engineGameStarted, engineTimeControl, gameResult, playerColor]);

  useEffect(() => {
    if (!engineGameStarted || gameResult || engineTimeControl?.minutes === null || !engineTimeControl) return;
    const timer = window.setInterval(() => syncEngineClock(), 100);
    return () => window.clearInterval(timer);
  }, [engineGameStarted, engineTimeControl, gameResult, syncEngineClock]);

  const completeEngineClockMove = useCallback((color: Color): boolean => {
    if (!engineTimeControl || engineTimeControl.minutes === null || !engineClockRef.current) return true;
    if (!syncEngineClock()) return false;
    if (activeClockColorRef.current !== color) return false;
    engineClockRef.current = {
      ...engineClockRef.current,
      [color]: engineClockRef.current[color] + engineTimeControl.incrementSeconds * 1000,
    };
    activeClockColorRef.current = color === 'w' ? 'b' : 'w';
    lastClockTickRef.current = Date.now();
    setEngineClock(engineClockRef.current);
    return true;
  }, [engineTimeControl, syncEngineClock]);

  const currentTheme: BoardTheme = boardThemes[boardTheme] || boardThemes.maple;

  // Effective FEN displayed on the board (allows stepping and previewing move-by-move explanations)
  const effectiveFen = previewFen || boardFen;

  // Board matrix representation safely computed from effectiveFen (works even for empty boards!)
  const boardMatrix = useMemo(() => {
    return fenToMatrix(effectiveFen);
  }, [effectiveFen]);

  // Side to move parsed from FEN
  const currentTurn: Color = useMemo(() => {
    const parts = boardFen.trim().split(' ');
    return parts[1] === 'b' ? 'b' : 'w';
  }, [boardFen]);

  const checkedKingSquare = useMemo<Square | null>(() => {
    if (activeTab !== 'play_engine' || !lastEngineMove) return null;
    try {
      const chess = new Chess(boardFen);
      if (!chess.isCheck() || chess.turn() !== playerColor) return null;
      for (const [rankIndex, row] of chess.board().entries()) {
        for (const [fileIndex, piece] of row.entries()) {
          if (piece?.type === 'k' && piece.color === playerColor) {
            return `${String.fromCharCode(97 + fileIndex)}${8 - rankIndex}` as Square;
          }
        }
      }
    } catch {
      return null;
    }
    return null;
  }, [activeTab, boardFen, lastEngineMove, playerColor]);

  // Compute legal destination squares for the currently selected piece
  const legalDestinations = useMemo(() => {
    if (!selectedSquare) return [];

    // Attempt using chess.js if the position has valid kings
    try {
      const chess = new Chess(boardFen);
      const moves = chess.moves({ square: selectedSquare, verbose: true });
      return moves.map((m) => m.to as Square);
    } catch {
      // If position has custom layout without standard rules, allow moving to any square
      return [];
    }
  }, [boardFen, selectedSquare]);

  // Clear nested navigation and return strictly to the Practice Home Screen
  const handleReturnToPracticeHome = useCallback(() => {
    engineSessionRef.current += 1;
    setAnimatingEnginePiece(null);
    setIsEngineThinking(false);
    setEngineGameStarted(false);
    setEngineClock(null);
    engineClockRef.current = null;
    setEngineSetupStep('entry');
    setGameResult(null);
    setDidPlayerResign(false);
    setDrawNotice(null);
    setIsDrawPending(false);
    reviewClassificationAbortRef.current?.abort();
    reviewClassificationAbortRef.current = null;
    setReviewClassifications([]);
    setReviewClassificationSummary(null);
    setIsClassifyingGame(false);
    setClassificationProgress(null);
    setClassificationError(null);
    setScreenshotError(null);
    setScreenshotInfo(null);
    setPendingPromotion(null);
    setIsCompletedGameReviewOpen(false);
    setCompletedGameReview(null);
    setIsPuzzleActive(false);
    setPuzzleMoveFeedback(null);
    setBoardFen(START_FEN);
    setCustomFenInput(START_FEN);
    setSelectedSquare(null);
    setEngineAnalysis(null);
    setPreviewFen(null);
    setActiveExplanationIndex(null);
    setIsAnalysisMode(false);
    setAnalyzedBaseFen(null);
    setAnalysisMoveHistory([]);
    setAnalysisFenHistory([]);
    setExplorerMoveHistory([]);
    setExplorerFenHistory([START_FEN]);
    setActiveTab('home');
  }, []);

  // Keyboard shortcut listener for Esc
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isEngineBoardFullscreen) {
          // Never abandon a live engine game by accident; use Resign or the close button.
          return;
        }
        if (isEngineWizardActive && engineSetupStep !== 'entry') {
          setEngineSetupStep((step) => (step === 'level' ? 'time' : 'entry'));
          return;
        }
        if (activeTab !== 'home') {
          handleReturnToPracticeHome();
          return;
        }
        onClose();
      }
    };
    if (isOpen) {
      void prepareStockfish().catch(() => undefined);
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose, isEngineBoardFullscreen, isEngineWizardActive, engineSetupStep, activeTab, handleReturnToPracticeHome]);

  useEffect(() => {
    if (!isCompletedGameReviewOpen || !completedGameReview) return;
    const handleArrowNav = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setReviewPlyIndex((current) => Math.max(0, current - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setReviewPlyIndex((current) => Math.min(completedGameReview.moves.length, current + 1));
      }
    };
    window.addEventListener('keydown', handleArrowNav);
    return () => window.removeEventListener('keydown', handleArrowNav);
  }, [isCompletedGameReviewOpen, completedGameReview]);

  useEffect(() => {
    if (!isCompletedGameReviewOpen || !completedGameReview) return;

    let isCurrentReview = true;
    setIsReviewAnalysisLoading(true);
    setReviewAnalysisError(null);
    setReviewPositionAnalysis(null);
    analyzePositionStockfish18(completedGameReview.fens[reviewPlyIndex])
      .then((analysis) => {
        if (isCurrentReview) setReviewPositionAnalysis(analysis);
      })
      .catch(() => {
        if (isCurrentReview) setReviewAnalysisError('Could not evaluate this game position.');
      })
      .finally(() => {
        if (isCurrentReview) setIsReviewAnalysisLoading(false);
      });

    return () => {
      isCurrentReview = false;
    };
  }, [isCompletedGameReviewOpen, completedGameReview, reviewPlyIndex]);

  // Handle Tab changes
  const handleTabChange = (tab: PracticeTab) => {
    if (tab === 'home') {
      handleReturnToPracticeHome();
      return;
    }
    setIsPuzzleActive(false);
    setIsCompletedGameReviewOpen(false);
    setActiveTab(tab);
    setAnalysisError(null);
    setSelectedSquare(null);
    setIsAnalysisMode(false);
    setEngineAnalysis(null);
    setAnalyzedBaseFen(null);
    setAnalysisMoveHistory([]);
    setAnalysisFenHistory([]);
    setPreviewFen(null);
    setActiveExplanationIndex(null);

    if (tab === 'explorer') {
      setBoardFen(START_FEN);
      setCustomFenInput(START_FEN);
      setExplorerMoveHistory([]);
      setExplorerFenHistory([START_FEN]);
    } else if (tab === 'play_engine') {
      openEngineSetup('entry');
      setSelectedEngineTimeControlId('blitz-5-0');
      setEngineTimeControl(null);
      setBoardFen(START_FEN);
      setCustomFenInput(START_FEN);
    } else if (tab === 'editor') {
      setSelectedTool('move'); // Board is playable by default!
    } else if (tab === 'puzzles') {
      setSelectedSquare(null);
      setPreviewFen(null);
    }
  };

  // Stable callback for updating board FEN from the Puzzles section
  const handleUpdateBoardFenFromPuzzles = useCallback((newFen: string) => {
    setBoardFen(newFen);
    setCustomFenInput(newFen);
    setPreviewFen(null);
    setSelectedSquare(null);
  }, []);

  // ----------------------------------------------------
  // BOARD SQUARE CLICK HANDLERS (PLAYABLE ACROSS ALL TABS)
  // ----------------------------------------------------

  // Board Editor Square Click
  const handleSquareClickEditor = (square: Square) => {
    setAnalysisError(null);

    // =========================================================================
    // ANALYSIS MODE: BOARD IS STRICTLY PLAYABLE! ALL EDITING OPTIONS ARE LOCKED.
    // User can make legal moves on the board or play the engine's suggested move.
    // =========================================================================
    if (isAnalysisMode) {
      const file = square.charCodeAt(0) - 97;
      const rank = 8 - parseInt(square[1], 10);
      const clickedPiece = boardMatrix[rank]?.[file];

      // If user clicks while previewing an explanation step, return to live board
      if (previewFen) {
        setPreviewFen(null);
        setActiveExplanationIndex(null);
      }

      // 1. No piece selected yet: only allow selecting pieces of the side to move
      if (!selectedSquare) {
        if (clickedPiece && clickedPiece.color === currentTurn) {
          setSelectedSquare(square);
        }
        return;
      }

      // 2. Clicked the same square -> deselect
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      // 3. Clicked another piece of the current player's side -> switch selection
      if (clickedPiece && clickedPiece.color === currentTurn) {
        setSelectedSquare(square);
        return;
      }

      // 4. Target square clicked -> execute standard legal move via chess.js
      try {
        const chess = new Chess(boardFen);
        const move = chess.move({
          from: selectedSquare,
          to: square,
          promotion: 'q',
        });

        if (move) {
          if (move.captured) chessAudio.playCapture();
          else chessAudio.playMove();

          const nextFen = chess.fen();
          setBoardFen(nextFen);
          setCustomFenInput(nextFen);
          setSelectedSquare(null);
          setPreviewFen(null);
          setActiveExplanationIndex(null);
          setAnalysisMoveHistory((prev) => [...prev, move.san]);
          setAnalysisFenHistory((prev) => [...prev, nextFen]);

          // Automatically analyze the new position with Stockfish
          setIsAnalyzing(true);
          analyzePositionStockfish18(nextFen)
            .then((res) => {
              setEngineAnalysis(res);
            })
            .catch(() => {})
            .finally(() => {
              setIsAnalyzing(false);
            });
          return;
        }
      } catch {
        // Invalid or illegal move
      }

      setSelectedSquare(null);
      return;
    }

    // =========================================================================
    // STANDARD BOARD EDITOR (BEFORE ANALYSIS): EDITING AND SETUP MODE
    // =========================================================================

    // If a piece placement brush or erase tool is active
    if (selectedTool !== 'move') {
      const matrix = fenToMatrix(boardFen);
      const file = square.charCodeAt(0) - 97;
      const rank = 8 - parseInt(square[1], 10);

      if (selectedTool === 'trash') {
        matrix[rank][file] = null;
      } else {
        const color = selectedTool[0] as Color;
        const type = selectedTool[1].toLowerCase() as PieceSymbol;
        matrix[rank][file] = { type, color };
      }

      const newFen = matrixToFen(matrix, currentTurn);
      setBoardFen(newFen);
      setCustomFenInput(newFen);
      setEngineAnalysis(null);
      chessAudio.playMove();
      return;
    }

    // Play/Move mode (interactive playable board):
    const file = square.charCodeAt(0) - 97;
    const rank = 8 - parseInt(square[1], 10);
    const clickedPiece = boardMatrix[rank]?.[file];

    // Case 1: No square currently selected
    if (!selectedSquare) {
      if (clickedPiece) {
        setSelectedSquare(square);
      }
      return;
    }

    // Case 2: Clicked the same square -> deselect
    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    // Case 3: Destination square clicked -> execute move!
    try {
      // First attempt standard legal move via chess.js
      const chess = new Chess(boardFen);
      const move = chess.move({
        from: selectedSquare,
        to: square,
        promotion: 'q',
      });

      if (move) {
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const newFen = chess.fen();
        setBoardFen(newFen);
        setCustomFenInput(newFen);
        setSelectedSquare(null);
        setEngineAnalysis(null);
        return;
      }
    } catch {
      // Position might be custom arrangement
    }

    // Fallback move for custom board arrangements
    const matrix = fenToMatrix(boardFen);
    const fromFile = selectedSquare.charCodeAt(0) - 97;
    const fromRank = 8 - parseInt(selectedSquare[1], 10);
    const pieceToMove = matrix[fromRank]?.[fromFile];

    if (pieceToMove) {
      // If user clicked another piece of the same color, switch selection
      if (clickedPiece && clickedPiece.color === pieceToMove.color) {
        setSelectedSquare(square);
        return;
      }

      const isCapture = !!matrix[rank]?.[file];
      matrix[fromRank][fromFile] = null;
      matrix[rank][file] = pieceToMove;

      if (isCapture) chessAudio.playCapture();
      else chessAudio.playMove();

      const nextTurn: Color = currentTurn === 'w' ? 'b' : 'w';
      const newFen = matrixToFen(matrix, nextTurn);
      setBoardFen(newFen);
      setCustomFenInput(newFen);
      setSelectedSquare(null);
      setEngineAnalysis(null);
    } else {
      setSelectedSquare(null);
    }
  };

  // Opening Explorer Square Click (Playable board that updates statistics)
  const handleSquareClickExplorer = (square: Square) => {
    const file = square.charCodeAt(0) - 97;
    const rank = 8 - parseInt(square[1], 10);
    const clickedPiece = boardMatrix[rank]?.[file];

    if (!selectedSquare) {
      if (clickedPiece && clickedPiece.color === currentTurn) {
        setSelectedSquare(square);
      }
      return;
    }

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    try {
      const chess = new Chess(boardFen);
      const move = chess.move({
        from: selectedSquare,
        to: square,
        promotion: 'q',
      });

      if (move) {
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const newFen = chess.fen();
        setBoardFen(newFen);
        setExplorerMoveHistory((prev) => [...prev, move.san]);
        setExplorerFenHistory((prev) => [...prev, newFen]);
        setSelectedSquare(null);
      } else {
        if (clickedPiece && clickedPiece.color === currentTurn) {
          setSelectedSquare(square);
        } else {
          setSelectedSquare(null);
        }
      }
    } catch {
      setSelectedSquare(null);
    }
  };

  // Helper to execute engine's move with human-like natural thinking time and smooth piece animation
  const executeEngineMoveWithAnimation = useCallback(
    async (
      currentFen: string,
      timeControl: TimeControl | null,
      sessionId: number,
      thinkStartTime: number
    ) => {
      try {
        const engineMove = await getStockfish18Move(currentFen, engineLevel);
        if (engineSessionRef.current !== sessionId) return;

        // Ensure human-like natural thinking pacing so player can follow engine play comfortably
        const elapsed = Date.now() - thinkStartTime;
        const naturalThinkingDelay = Math.max(0, 650 - elapsed);
        if (naturalThinkingDelay > 0) {
          await new Promise((res) => setTimeout(res, naturalThinkingDelay));
        }
        if (engineSessionRef.current !== sessionId) return;

        const engineChess = new Chess(currentFen);
        const piece = engineChess.get(engineMove.from);
        if (!piece) {
          const engineColor = engineChess.turn();
          const engineResult = engineChess.move({
            from: engineMove.from,
            to: engineMove.to,
            promotion: engineMove.promotion || 'q',
          });
          if (timeControl && timeControl.minutes !== null && engineClockRef.current) {
            if (!completeEngineClockMove(engineColor)) return;
          } else {
            activeClockColorRef.current = engineColor === 'w' ? 'b' : 'w';
            lastClockTickRef.current = Date.now();
          }
          if (engineResult.captured) chessAudio.playCapture();
          else chessAudio.playMove();

          setBoardFen(engineChess.fen());
          setEngineGameHistory((prev) => [
            ...prev,
            { san: engineResult.san, from: engineResult.from, to: engineResult.to },
          ]);
          setLastEngineMove({ from: engineResult.from, to: engineResult.to });
          setEngineEvalBar(engineMove.evalScore);
          if (engineChess.isGameOver()) {
            if (engineChess.isCheckmate()) setGameResult('engine');
            else setGameResult('draw');
          }
          setIsEngineThinking(false);
          return;
        }

        // Secondary rook piece if move is castling
        let secondaryPiece: EnginePieceAnimationState['secondaryPiece'] = undefined;
        const rookMove = getCastlingRookMove(piece, engineMove.from, engineMove.to);
        if (rookMove) {
          const rookPiece = engineChess.get(rookMove.from);
          if (rookPiece) {
            secondaryPiece = {
              piece: { type: rookPiece.type, color: rookPiece.color },
              from: rookMove.from,
              to: rookMove.to,
            };
          }
        }

        // Mount the animated piece at its origin position
        setAnimatingEnginePiece({
          piece: { type: piece.type, color: piece.color },
          from: engineMove.from,
          to: engineMove.to,
          isMoving: false,
          secondaryPiece,
        });
        // Highlight only the moving piece origin square during transit
        setLastEngineMove({ from: engineMove.from, to: engineMove.from });

        // Trigger the smooth gliding CSS transform in the next frame
        await new Promise((res) => setTimeout(res, 25));
        if (engineSessionRef.current !== sessionId) return;
        setAnimatingEnginePiece((prev) => (prev ? { ...prev, isMoving: true } : null));

        // Wait for the slide transition to smoothly land on destination square (420ms)
        await new Promise((res) => setTimeout(res, 440));
        if (engineSessionRef.current !== sessionId) return;

        // Finalize move on chess engine instance
        const engineColor = engineChess.turn();
        const engineResult = engineChess.move({
          from: engineMove.from,
          to: engineMove.to,
          promotion: engineMove.promotion || 'q',
        });

        // Switch active clocks
        if (timeControl && timeControl.minutes !== null && engineClockRef.current) {
          if (!completeEngineClockMove(engineColor)) {
            setAnimatingEnginePiece(null);
            setIsEngineThinking(false);
            return;
          }
        } else {
          activeClockColorRef.current = engineColor === 'w' ? 'b' : 'w';
          lastClockTickRef.current = Date.now();
        }

        // Audible move feedback at arrival
        if (engineResult.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        // Apply updated board state
        setBoardFen(engineChess.fen());
        setEngineGameHistory((prev) => [
          ...prev,
          { san: engineResult.san, from: engineResult.from, to: engineResult.to },
        ]);
        setLastEngineMove({ from: engineResult.from, to: engineResult.to });
        setEngineEvalBar(engineMove.evalScore);

        if (engineChess.isGameOver()) {
          if (engineChess.isCheckmate()) {
            setGameResult('engine');
          } else {
            setGameResult('draw');
          }
        }
      } catch {
        // Handle exception cleanly
      } finally {
        if (engineSessionRef.current === sessionId) {
          setAnimatingEnginePiece(null);
          setIsEngineThinking(false);
        }
      }
    },
    [engineLevel, completeEngineClockMove]
  );

  // Play Engine Square Click (play against Stockfish)
  const handleSquareClickPlayEngine = async (square: Square) => {
    if (!engineGameStarted || isEngineThinking || animatingEnginePiece !== null || isDrawPending || gameResult || !syncEngineClock()) return;

    const file = square.charCodeAt(0) - 97;
    const rank = 8 - parseInt(square[1], 10);
    const clickedPiece = boardMatrix[rank]?.[file];

    if (currentTurn !== playerColor) return;

    if (!selectedSquare) {
      if (clickedPiece && clickedPiece.color === playerColor) {
        setSelectedSquare(square);
      }
      return;
    }

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    try {
      const chess = new Chess(boardFen);
      const move = chess.move({
        from: selectedSquare,
        to: square,
        promotion: 'q',
      });

      if (!move) {
        if (clickedPiece && clickedPiece.color === playerColor) {
          setSelectedSquare(square);
        } else {
          setSelectedSquare(null);
        }
        return;
      }
      if (!completeEngineClockMove(move.color)) return;

      // Execute Player move
      setSelectedSquare(null);
      setLastEngineMove(null);
      if (move.captured) chessAudio.playCapture();
      else chessAudio.playMove();

      const fenAfterPlayer = chess.fen();
      setBoardFen(fenAfterPlayer);
      setEngineGameHistory((prev) => [...prev, { san: move.san, from: move.from, to: move.to }]);

      if (chess.isGameOver()) {
        if (chess.isCheckmate()) {
          setGameResult('player');
        } else {
          setGameResult('draw');
        }
        return;
      }

      // Stockfish Engine Response scaled by Level (1 to 18) with natural thinking & smooth piece animation
      setIsEngineThinking(true);
      const thinkStartTime = Date.now();
      const currentSession = engineSessionRef.current;
      void executeEngineMoveWithAnimation(
        fenAfterPlayer,
        engineTimeControl,
        currentSession,
        thinkStartTime
      );
    } catch {
      setSelectedSquare(null);
    }
  };

  // Puzzle Square Click (interactive solving and free move exploration on board)
  const handleSquareClickPuzzles = (square: Square) => {
    if (isPuzzleInteractionLocked) return;

    const file = square.charCodeAt(0) - 97;
    const rank = 8 - parseInt(square[1], 10);
    const clickedPiece = boardMatrix[rank]?.[file];

    if (!selectedSquare) {
      // Pick up any piece of the current turn
      if (clickedPiece && clickedPiece.color === currentTurn) {
        setSelectedSquare(square);
      }
      return;
    }

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    // Switch selection if user clicked another piece of the current turn's side
    if (clickedPiece && clickedPiece.color === currentTurn) {
      setSelectedSquare(square);
      return;
    }

    // Execute move via chess.js
    try {
      const chess = new Chess(boardFen);
      const move = chess.move({
        from: selectedSquare,
        to: square,
        promotion: 'q',
      });

      if (move) {
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const nextFen = chess.fen();
        setBoardFen(nextFen);
        setCustomFenInput(nextFen);
        setPreviewFen(null);
        setSelectedSquare(null);

        if (onPuzzleMoveAttemptRef.current) {
          onPuzzleMoveAttemptRef.current(move.san, nextFen, move.from as Square, move.to as Square);
        }
        return;
      }
    } catch {
      // Illegal move attempt
    }

    // If move was not legal, check if user clicked another piece of the same side
    if (clickedPiece && clickedPiece.color === currentTurn) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  };

  // ----------------------------------------------------
  // UNIFIED DRAG-AND-DROP & PAWN PROMOTION HANDLERS
  // ----------------------------------------------------
  const executePracticeMove = (
    from: Square,
    to: Square,
    tabOverride?: PracticeTab,
    promotionPiece?: PieceSymbol
  ): boolean => {
    const tab = tabOverride || activeTab;

    // 1. PLAY AGAINST ENGINE
    if (tab === 'play_engine') {
      if (
        !engineGameStarted ||
        isEngineThinking ||
        animatingEnginePiece !== null ||
        isDrawPending ||
        gameResult ||
        currentTurn !== playerColor ||
        !syncEngineClock()
      ) {
        return false;
      }

      if (!promotionPiece && isLegalPromotionMove(boardFen, from, to)) {
        setPendingPromotion({ from, to, color: playerColor, tab: 'play_engine' });
        setSelectedSquare(null);
        return true;
      }

      try {
        const chess = new Chess(boardFen);
        const move = chess.move({
          from,
          to,
          promotion: promotionPiece || 'q',
        });
        if (!move) return false;
        if (!completeEngineClockMove(move.color)) return false;

        setPendingPromotion(null);
        setSelectedSquare(null);
        setLastEngineMove(null);
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const fenAfterPlayer = chess.fen();
        setBoardFen(fenAfterPlayer);
        setEngineGameHistory((prev) => [...prev, { san: move.san, from: move.from, to: move.to }]);

        if (chess.isGameOver()) {
          if (chess.isCheckmate()) {
            setGameResult('player');
          } else {
            setGameResult('draw');
          }
          return true;
        }

        setIsEngineThinking(true);
        const thinkStartTime = Date.now();
        const currentSession = engineSessionRef.current;
        void executeEngineMoveWithAnimation(
          fenAfterPlayer,
          engineTimeControl,
          currentSession,
          thinkStartTime
        );
        return true;
      } catch {
        return false;
      }
    }

    // 2. PUZZLES
    if (tab === 'puzzles') {
      if (isPuzzleInteractionLocked) return false;

      if (!promotionPiece && isLegalPromotionMove(boardFen, from, to)) {
        setPendingPromotion({ from, to, color: currentTurn, tab: 'puzzles' });
        setSelectedSquare(null);
        return true;
      }

      try {
        const chess = new Chess(boardFen);
        const move = chess.move({
          from,
          to,
          promotion: promotionPiece || 'q',
        });
        if (!move) return false;

        setPendingPromotion(null);
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const nextFen = chess.fen();
        setBoardFen(nextFen);
        setCustomFenInput(nextFen);
        setPreviewFen(null);
        setSelectedSquare(null);

        if (onPuzzleMoveAttemptRef.current) {
          onPuzzleMoveAttemptRef.current(move.san, nextFen, move.from as Square, move.to as Square);
        }
        return true;
      } catch {
        return false;
      }
    }

    // 3. OPENING EXPLORER
    if (tab === 'explorer') {
      if (!promotionPiece && isLegalPromotionMove(boardFen, from, to)) {
        setPendingPromotion({ from, to, color: currentTurn, tab: 'explorer' });
        setSelectedSquare(null);
        return true;
      }

      try {
        const chess = new Chess(boardFen);
        const move = chess.move({
          from,
          to,
          promotion: promotionPiece || 'q',
        });
        if (!move) return false;

        setPendingPromotion(null);
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const newFen = chess.fen();
        setBoardFen(newFen);
        setExplorerMoveHistory((prev) => [...prev, move.san]);
        setExplorerFenHistory((prev) => [...prev, newFen]);
        setSelectedSquare(null);
        return true;
      } catch {
        return false;
      }
    }

    // 4. BOARD EDITOR / ANALYSIS BOARD
    if (tab === 'editor') {
      setAnalysisError(null);
      if (previewFen) {
        setPreviewFen(null);
        setActiveExplanationIndex(null);
      }

      if (isAnalysisMode) {
        if (!promotionPiece && isLegalPromotionMove(boardFen, from, to)) {
          setPendingPromotion({ from, to, color: currentTurn, tab: 'editor' });
          setSelectedSquare(null);
          return true;
        }

        try {
          const chess = new Chess(boardFen);
          const move = chess.move({
            from,
            to,
            promotion: promotionPiece || 'q',
          });
          if (!move) return false;

          setPendingPromotion(null);
          if (move.captured) chessAudio.playCapture();
          else chessAudio.playMove();

          const nextFen = chess.fen();
          setBoardFen(nextFen);
          setCustomFenInput(nextFen);
          setSelectedSquare(null);
          setPreviewFen(null);
          setActiveExplanationIndex(null);
          setAnalysisMoveHistory((prev) => [...prev, move.san]);
          setAnalysisFenHistory((prev) => [...prev, nextFen]);

          setIsAnalyzing(true);
          analyzePositionStockfish18(nextFen)
            .then((res) => setEngineAnalysis(res))
            .catch(() => {})
            .finally(() => setIsAnalyzing(false));
          return true;
        } catch {
          return false;
        }
      }

      // Standard Board Editor (setup mode): try legal chess.js move first, then free custom drag
      if (selectedTool !== 'move') return false;

      if (!promotionPiece && isLegalPromotionMove(boardFen, from, to)) {
        setPendingPromotion({ from, to, color: currentTurn, tab: 'editor' });
        setSelectedSquare(null);
        return true;
      }

      try {
        const chess = new Chess(boardFen);
        const move = chess.move({
          from,
          to,
          promotion: promotionPiece || 'q',
        });
        if (move) {
          setPendingPromotion(null);
          if (move.captured) chessAudio.playCapture();
          else chessAudio.playMove();

          const newFen = chess.fen();
          setBoardFen(newFen);
          setCustomFenInput(newFen);
          setSelectedSquare(null);
          setEngineAnalysis(null);
          return true;
        }
      } catch {
        // Custom board arrangement fallback below
      }

      const matrix = fenToMatrix(boardFen);
      const fromFile = from.charCodeAt(0) - 97;
      const fromRank = 8 - parseInt(from[1], 10);
      const toFile = to.charCodeAt(0) - 97;
      const toRank = 8 - parseInt(to[1], 10);
      const pieceToMove = matrix[fromRank]?.[fromFile];
      const targetPiece = matrix[toRank]?.[toFile];

      if (!pieceToMove) return false;
      if (targetPiece && targetPiece.color === pieceToMove.color) {
        return false;
      }

      matrix[fromRank][fromFile] = null;
      matrix[toRank][toFile] = pieceToMove;

      if (targetPiece) chessAudio.playCapture();
      else chessAudio.playMove();

      const nextTurn: Color = currentTurn === 'w' ? 'b' : 'w';
      const newFen = matrixToFen(matrix, nextTurn);
      setBoardFen(newFen);
      setCustomFenInput(newFen);
      setSelectedSquare(null);
      setEngineAnalysis(null);
      return true;
    }

    return false;
  };

  const canDragPracticePiece = (_square: Square, piece: DraggablePieceInfo): boolean => {
    if (pendingPromotion) return false;
    if (activeTab === 'editor') {
      if (isAnalysisMode) {
        return piece.color === currentTurn;
      }
      return selectedTool === 'move';
    }
    if (activeTab === 'explorer') {
      return piece.color === currentTurn;
    }
    if (activeTab === 'puzzles') {
      return !isPuzzleInteractionLocked && piece.color === currentTurn;
    }
    if (activeTab === 'play_engine') {
      return (
        engineGameStarted &&
        !isEngineThinking &&
        animatingEnginePiece === null &&
        !isDrawPending &&
        !gameResult &&
        currentTurn === playerColor &&
        piece.color === playerColor
      );
    }
    return false;
  };

  const practiceDrag = useChessboardDrag({
    boardRef: practiceBoardRef,
    flipped: isFlipped,
    enabled:
      isOpen &&
      !isEngineBoardFullscreen &&
      !isCompletedGameReviewOpen &&
      activeTab !== 'home' &&
      !pendingPromotion,
    resetKey: `${activeTab}|${boardFen}|${isAnalysisMode}|${selectedTool}`,
    canDragPiece: canDragPracticePiece,
    onDragStartSelect: (sq) => {
      if (previewFen) {
        setPreviewFen(null);
        setActiveExplanationIndex(null);
      }
      setSelectedSquare(sq);
    },
    onDropMove: (from, to) => executePracticeMove(from, to),
  });

  const engineDrag = useChessboardDrag({
    boardRef: engineBoardRef,
    flipped: isFlipped,
    enabled: isOpen && isEngineBoardFullscreen && !gameResult && !pendingPromotion,
    resetKey: `engine|${boardFen}|${gameResult || ''}`,
    canDragPiece: canDragPracticePiece,
    onDragStartSelect: (sq) => setSelectedSquare(sq),
    onDropMove: (from, to) => executePracticeMove(from, to, 'play_engine'),
  });

  const renderPromotionPicker = () => {
    if (!pendingPromotion) return null;
    const options: PieceSymbol[] = ['q', 'r', 'b', 'n'];
    return (
      <div
        className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
        onClick={() => setPendingPromotion(null)}
      >
        <div
          className="rounded-xl border border-amber-400/50 bg-[#151822] p-3 shadow-2xl space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-center text-xs font-bold uppercase tracking-wider text-amber-300">
            Choose Promotion
          </div>
          <div className="grid grid-cols-4 gap-2">
            {options.map((promo) => (
              <button
                key={promo}
                type="button"
                onClick={() =>
                  executePracticeMove(
                    pendingPromotion.from,
                    pendingPromotion.to,
                    pendingPromotion.tab,
                    promo
                  )
                }
                className="h-14 w-14 rounded-lg border border-zinc-700 bg-zinc-900/90 p-1.5 hover:border-amber-400 hover:bg-amber-500/20 transition-colors cursor-pointer"
                title={`Promote to ${promo.toUpperCase()}`}
              >
                <ChessPiece type={promo} color={pendingPromotion.color} />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  // ----------------------------------------------------
  // CLEAR ALL & RESET HANDLERS
  // ----------------------------------------------------
  const handleClearBoard = () => {
    // Set 64 squares completely empty
    setBoardFen(EMPTY_FEN);
    setCustomFenInput(EMPTY_FEN);
    setSelectedSquare(null);
    setEngineAnalysis(null);
    setAnalysisError(null);
    chessAudio.playMove();
  };

  const handleResetStartingPosition = () => {
    setBoardFen(START_FEN);
    setCustomFenInput(START_FEN);
    setSelectedSquare(null);
    setSelectedTool('move'); // Reset to playable move mode
    setEngineAnalysis(null);
    setAnalysisError(null);
    chessAudio.playMove();
  };

  const handleApplyCustomFen = () => {
    const input = customFenInput.trim();
    if (!input) {
      setAnalysisError('Please enter a FEN string before loading.');
      return;
    }

    const fenCheck = validateChessFen(input);
    if (!fenCheck.valid || !fenCheck.normalizedFen) {
      // Never silently replace an invalid FEN with the starting position
      setAnalysisError(
        fenCheck.error ||
          'Invalid FEN position. Ensure there are 8 ranks, exactly 1 White King and 1 Black King, and no pawns on rank 1 or 8.'
      );
      return;
    }

    analysisRequestIdRef.current += 1;
    const validFen = fenCheck.normalizedFen;
    setBoardFen(validFen);
    setCustomFenInput(validFen);
    setSelectedSquare(null);
    setEngineAnalysis(null);
    setAnalysisError(null);
    setScreenshotError(null);
    setScreenshotInfo(null);
    chessAudio.playMove();

    // If user is currently in Analysis Mode, immediately analyze the newly loaded FEN
    if (isAnalysisMode || editorSubMode === 'analysis') {
      void runEngineAnalysisForFen(validFen);
    }
  };

  // Update castling rights or en passant square in Board Editor without losing pieces
  const handleToggleCastlingRight = (flag: 'K' | 'Q' | 'k' | 'q') => {
    const parts = boardFen.trim().split(/\s+/);
    if (parts.length < 4) return;
    const current = parts[2] === '-' ? '' : parts[2];
    const nextSet = new Set(current.split(''));
    if (nextSet.has(flag)) nextSet.delete(flag);
    else nextSet.add(flag);
    const ordered = (['K', 'Q', 'k', 'q'] as const).filter((c) => nextSet.has(c)).join('') || '-';
    parts[2] = ordered;
    const nextFen = parts.join(' ');
    analysisRequestIdRef.current += 1;
    setBoardFen(nextFen);
    setCustomFenInput(nextFen);
    setEngineAnalysis(null);
    setAnalysisError(null);
  };

  const handleChangeEnPassantSquare = (epSquare: string) => {
    const parts = boardFen.trim().split(/\s+/);
    if (parts.length < 4) return;
    parts[3] = epSquare || '-';
    const nextFen = parts.join(' ');
    analysisRequestIdRef.current += 1;
    setBoardFen(nextFen);
    setCustomFenInput(nextFen);
    setEngineAnalysis(null);
    setAnalysisError(null);
  };

  const handleSyncBoardFromPgn = useCallback((payload: PgnBoardSyncPayload) => {
    analysisRequestIdRef.current += 1;
    setBoardFen(payload.fen);
    setCustomFenInput(payload.fen);
    setPreviewFen(null);
    setSelectedSquare(null);
    setPgnBoardHighlight({
      lastMove: payload.lastMove,
      suggestedArrow: payload.suggestedArrow,
    });
  }, []);

  const handleAnalyzeVideoLink = async () => {
    const trimmed = videoLinkInput.trim();
    if (!trimmed) {
      setVideoError('Please paste a YouTube or video link first.');
      return;
    }

    setVideoFileName(trimmed);
    setIsAnalyzingVideo(true);
    setVideoError(null);
    setVideoResult(null);
    setVideoProgress({
      stage: 'loading',
      percent: 10,
      message: 'Opening video link for PGN extraction...',
    });

    try {
      const result = await analyzeChessVideoUrlToPgn(trimmed, (prog) => {
        setVideoProgress(prog);
      });
      setVideoResult(result);
      setVideoImportedPgn(result.pgn);
      setVideoAutoAnalyzeKey((prev) => prev + 1);
      setEditorSubMode('pgn');
      setIsAnalysisMode(false);
      setIsAnalyzing(false);
      setAnalysisError(null);
    } catch (err) {
      setVideoError(
        err instanceof Error
          ? err.message
          : 'Could not extract a chess game from this link. Please try a public YouTube video or upload a video file.'
      );
    } finally {
      setIsAnalyzingVideo(false);
    }
  };

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setVideoFileName(file.name);
    setIsAnalyzingVideo(true);
    setVideoError(null);
    setVideoResult(null);
    setVideoProgress({
      stage: 'loading',
      percent: 5,
      message: 'Preparing chess video for PGN extraction...',
    });

    try {
      const result = await analyzeChessVideoToPgn(file, (prog) => {
        setVideoProgress(prog);
      });
      setVideoResult(result);
      setVideoImportedPgn(result.pgn);
      setVideoAutoAnalyzeKey((prev) => prev + 1);
      setEditorSubMode('pgn');
      setIsAnalysisMode(false);
      setIsAnalyzing(false);
      setAnalysisError(null);
    } catch (err) {
      setVideoError(
        err instanceof Error
          ? err.message
          : 'Could not convert this video into PGN. Please try a clearer MP4 or WebM recording.'
      );
    } finally {
      setIsAnalyzingVideo(false);
    }
  };

  const handleScreenshotFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isAnalysisMode) return;

    setIsAnalyzingScreenshot(true);
    setScreenshotError(null);
    setScreenshotInfo(null);
    setAnalysisError(null);

    try {
      const result = await analyzeChessScreenshot(file);
      setBoardFen(result.fen);
      setCustomFenInput(result.fen);
      setIsFlipped(result.orientation === 'black');
      setSelectedSquare(null);
      setEngineAnalysis(null);
      setPreviewFen(null);
      setActiveExplanationIndex(null);
      setScreenshotInfo(result);
      chessAudio.playMove();
    } catch (err) {
      setScreenshotError(
        err instanceof Error
          ? err.message
          : 'Could not recognize the chessboard screenshot. Please upload a clearer image or set up the board manually.'
      );
    } finally {
      setIsAnalyzingScreenshot(false);
    }
  };

  const handleToggleScreenshotTurn = () => {
    const parts = boardFen.trim().split(/\s+/);
    if (parts.length < 2) return;
    const nextTurn: 'w' | 'b' = parts[1] === 'b' ? 'w' : 'b';
    parts[1] = nextTurn;
    parts[3] = '-';
    const nextFen = parts.join(' ');
    const check = validateChessFen(nextFen);
    if (!check.valid || !check.normalizedFen) {
      setScreenshotError(
        check.error || 'Cannot switch side to move because the opposing king would be left in check.'
      );
      return;
    }
    setBoardFen(check.normalizedFen);
    setCustomFenInput(check.normalizedFen);
    setEngineAnalysis(null);
    setScreenshotError(null);
    setScreenshotInfo((prev) =>
      prev ? { ...prev, fen: check.normalizedFen!, sideToMove: nextTurn, sideToMoveDefaulted: false } : prev
    );
  };

  const handleCopyFen = () => {
    navigator.clipboard.writeText(boardFen);
    setCopiedFen(true);
    setTimeout(() => setCopiedFen(false), 2000);
  };

  // Stale-safe engine analyzer for any valid FEN (preserves board position seamlessly)
  const runEngineAnalysisForFen = async (targetFen: string) => {
    setAnalysisError(null);
    const fenCheck = validateChessFen(targetFen);
    if (!fenCheck.valid || !fenCheck.normalizedFen) {
      setAnalysisError(
        fenCheck.error ||
          'Position is not a legal chess state (check king counts, pawns on 1st/8th rank, or illegal check).'
      );
      return;
    }

    const requestId = ++analysisRequestIdRef.current;
    const cleanFen = fenCheck.normalizedFen;

    setEditorSubMode('analysis');
    setIsAnalysisMode(true);
    setSelectedTool('move');
    setSelectedSquare(null);
    setPreviewFen(null);
    setActiveExplanationIndex(null);
    setAnalyzedBaseFen(cleanFen);
    setAnalysisFenHistory([cleanFen]);
    setAnalysisMoveHistory([]);
    setIsAnalyzing(true);

    try {
      const result = await analyzePositionStockfish18(cleanFen);
      // Guard against stale async responses if board changed mid-analysis
      if (analysisRequestIdRef.current !== requestId) return;
      setEngineAnalysis(result);
      chessAudio.playMove();
    } catch {
      if (analysisRequestIdRef.current !== requestId) return;
      setAnalysisError('Could not analyze position. Please check board legality.');
    } finally {
      if (analysisRequestIdRef.current === requestId) {
        setIsAnalyzing(false);
      }
    }
  };

  // Position Analysis & Playable Mode Transition
  const handleAnalyzeWithStockfish = async () => {
    await runEngineAnalysisForFen(boardFen);
  };

  // Seamless switch back to Board Editor WITHOUT resetting boardFen
  const handleUnlockBoardEditor = () => {
    analysisRequestIdRef.current += 1;
    setEditorSubMode('editor');
    setIsAnalysisMode(false);
    setIsAnalyzing(false);
    setSelectedSquare(null);
    setPreviewFen(null);
    setActiveExplanationIndex(null);
    setAnalysisError(null);
    setSelectedTool('move');
  };

  // Play the move suggested by the position analyzer
  const handlePlaySuggestedMove = async () => {
    if (!engineAnalysis || isAnalyzing) return;
    try {
      const chess = new Chess(boardFen);
      let move = null;
      if (engineAnalysis.bestMoveFrom && engineAnalysis.bestMoveTo) {
        move = chess.move({
          from: engineAnalysis.bestMoveFrom,
          to: engineAnalysis.bestMoveTo,
          promotion: 'q',
        });
      }
      if (!move && engineAnalysis.bestMoveSan) {
        move = chess.move(engineAnalysis.bestMoveSan);
      }

      if (move) {
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const nextFen = chess.fen();
        setBoardFen(nextFen);
        setCustomFenInput(nextFen);
        setSelectedSquare(null);
        setPreviewFen(null);
        setActiveExplanationIndex(null);
        setAnalysisMoveHistory((prev) => [...prev, move.san]);
        setAnalysisFenHistory((prev) => [...prev, nextFen]);

        // Re-analyze position immediately for the next move
        setIsAnalyzing(true);
        try {
          const nextResult = await analyzePositionStockfish18(nextFen);
          setEngineAnalysis(nextResult);
        } catch {
          // retain
        } finally {
          setIsAnalyzing(false);
        }
      }
    } catch (err) {
      console.error('Failed to play suggested move:', err);
    }
  };

  // Play a specific move from the explanation continuation line
  const handlePlayExplanationMove = async (item: MoveExplanationItem) => {
    if (isAnalyzing) return;
    try {
      const chess = new Chess(boardFen);
      let move = null;
      if (item.from && item.to) {
        move = chess.move({
          from: item.from,
          to: item.to,
          promotion: 'q',
        });
      }
      if (!move && item.san) {
        move = chess.move(item.san);
      }

      if (move) {
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const nextFen = chess.fen();
        setBoardFen(nextFen);
        setCustomFenInput(nextFen);
        setSelectedSquare(null);
        setPreviewFen(null);
        setActiveExplanationIndex(null);
        setAnalysisMoveHistory((prev) => [...prev, move.san]);
        setAnalysisFenHistory((prev) => [...prev, nextFen]);

        setIsAnalyzing(true);
        try {
          const nextResult = await analyzePositionStockfish18(nextFen);
          setEngineAnalysis(nextResult);
        } catch {
          // retain
        } finally {
          setIsAnalyzing(false);
        }
      }
    } catch (err) {
      console.error('Failed to play explanation move:', err);
    }
  };

  // Undo last played move during analysis
  const handleAnalysisUndo = async () => {
    if (analysisFenHistory.length <= 1 || isAnalyzing) return;
    const newFenHistory = [...analysisFenHistory];
    newFenHistory.pop();
    const prevFen = newFenHistory[newFenHistory.length - 1];

    setAnalysisFenHistory(newFenHistory);
    setAnalysisMoveHistory((prev) => prev.slice(0, -1));
    setBoardFen(prevFen);
    setCustomFenInput(prevFen);
    setSelectedSquare(null);
    setPreviewFen(null);
    setActiveExplanationIndex(null);

    chessAudio.playMove();
    setIsAnalyzing(true);
    try {
      const newResult = await analyzePositionStockfish18(prevFen);
      setEngineAnalysis(newResult);
    } catch {
      // retain
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Reset to original position when analysis was first run
  const handleResetToAnalyzedBase = async () => {
    if (!analyzedBaseFen || isAnalyzing) return;
    setBoardFen(analyzedBaseFen);
    setCustomFenInput(analyzedBaseFen);
    setAnalysisFenHistory([analyzedBaseFen]);
    setAnalysisMoveHistory([]);
    setSelectedSquare(null);
    setPreviewFen(null);
    setActiveExplanationIndex(null);
    chessAudio.playMove();

    setIsAnalyzing(true);
    try {
      const newResult = await analyzePositionStockfish18(analyzedBaseFen);
      setEngineAnalysis(newResult);
    } catch {
      // retain
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ----------------------------------------------------
  // OPENING EXPLORER HANDLERS
  // ----------------------------------------------------
  const openingStats = useMemo(() => {
    if (activeTab !== 'explorer') return null;
    return getOpeningStatsForPosition(boardFen, explorerPlatform);
  }, [activeTab, boardFen, explorerPlatform]);

  // Dynamically identify the Opening, Variation, and ECO based on move history and board position
  const identifiedOpening = useMemo<IdentifiedOpening>(() => {
    return identifyOpeningAndVariation(explorerMoveHistory, boardFen);
  }, [explorerMoveHistory, boardFen]);

  // Augment candidate moves with their resulting opening variation, ECO, and popularity statistics
  const candidateMovesWithDetails = useMemo(() => {
    if (!openingStats?.moves || openingStats.moves.length === 0) return [];
    const totalCandidateGames = openingStats.moves.reduce((sum, m) => sum + m.gamesCount, 0);
    const maxGames = openingStats.moves[0]?.gamesCount || 1;

    return openingStats.moves.map((move, index) => {
      const nextIdentified = identifyOpeningAndVariation(
        [...explorerMoveHistory, move.san]
      );
      const popularityPct =
        totalCandidateGames > 0
          ? Math.round((move.gamesCount / totalCandidateGames) * 1000) / 10
          : 0;
      const relativePopularity = Math.round((move.gamesCount / maxGames) * 100);

      return {
        ...move,
        rank: index + 1,
        isMostPopular: index === 0,
        popularityPct,
        relativePopularity,
        nextOpeningName: nextIdentified.openingName,
        nextVariationName: nextIdentified.variationName,
        nextEco: nextIdentified.eco,
      };
    });
  }, [openingStats, explorerMoveHistory]);

  // The #1 most popular move played from this position
  const mostPopularMove = useMemo(() => {
    if (!candidateMovesWithDetails || candidateMovesWithDetails.length === 0) return null;
    return candidateMovesWithDetails[0];
  }, [candidateMovesWithDetails]);

  // Dynamic board coordinates and square mapping for the most popular move
  const popularMoveCoords = useMemo(() => {
    if (activeTab !== 'explorer' || !mostPopularMove) return null;
    try {
      const chess = new Chess(boardFen);
      const m = chess.move(mostPopularMove.san);
      if (!m) return null;
      const fromSquare = m.from as Square;
      const toSquare = m.to as Square;

      const getColRow = (sq: string) => {
        const fileCode = sq.charCodeAt(0) - 97; // 0..7 for a..h
        const rankNum = parseInt(sq[1], 10); // 1..8
        const col = isFlipped ? 7 - fileCode : fileCode;
        const row = isFlipped ? rankNum - 1 : 8 - rankNum;
        return { col, row };
      };

      const fromCoord = getColRow(fromSquare);
      const toCoord = getColRow(toSquare);

      return {
        fromSquare,
        toSquare,
        san: mostPopularMove.san,
        fromX: (fromCoord.col + 0.5) * 12.5,
        fromY: (fromCoord.row + 0.5) * 12.5,
        toX: (toCoord.col + 0.5) * 12.5,
        toY: (toCoord.row + 0.5) * 12.5,
      };
    } catch {
      return null;
    }
  }, [activeTab, mostPopularMove, boardFen, isFlipped]);

  // Dynamic board coordinates and arrow mapping for Stockfish suggested move in Analysis Mode
  const suggestedMoveCoords = useMemo(() => {
    if (activeTab !== 'editor' || !engineAnalysis) return null;
    const fromSquare = engineAnalysis.bestMoveFrom;
    const toSquare = engineAnalysis.bestMoveTo;
    if (!fromSquare || !toSquare) return null;

    const getColRow = (sq: string) => {
      const fileCode = sq.charCodeAt(0) - 97; // 0..7 for a..h
      const rankNum = parseInt(sq[1], 10); // 1..8
      const col = isFlipped ? 7 - fileCode : fileCode;
      const row = isFlipped ? rankNum - 1 : 8 - rankNum;
      return { col, row };
    };

    const fromCoord = getColRow(fromSquare);
    const toCoord = getColRow(toSquare);

    return {
      fromSquare,
      toSquare,
      san: engineAnalysis.bestMoveSan,
      fromX: (fromCoord.col + 0.5) * 12.5,
      fromY: (fromCoord.row + 0.5) * 12.5,
      toX: (toCoord.col + 0.5) * 12.5,
      toY: (toCoord.row + 0.5) * 12.5,
    };
  }, [activeTab, engineAnalysis, isFlipped]);

  const handleExplorerMoveSelect = (san: string) => {
    try {
      const chess = new Chess(boardFen);
      const move = chess.move(san);
      if (move) {
        if (move.captured) chessAudio.playCapture();
        else chessAudio.playMove();

        const newFen = chess.fen();
        setBoardFen(newFen);
        setExplorerMoveHistory((prev) => [...prev, san]);
        setExplorerFenHistory((prev) => [...prev, newFen]);
        setSelectedSquare(null);
      }
    } catch {
      // Invalid move
    }
  };

  const handleExplorerStepBack = () => {
    if (explorerFenHistory.length <= 1) return;
    const nextFens = explorerFenHistory.slice(0, -1);
    const nextMoves = explorerMoveHistory.slice(0, -1);
    setExplorerFenHistory(nextFens);
    setExplorerMoveHistory(nextMoves);
    setBoardFen(nextFens[nextFens.length - 1]);
    setSelectedSquare(null);
    chessAudio.playMove();
  };

  const handleExplorerReset = () => {
    setBoardFen(START_FEN);
    setExplorerMoveHistory([]);
    setExplorerFenHistory([START_FEN]);
    setSelectedSquare(null);
    chessAudio.playMove();
  };

  // ----------------------------------------------------
  // PLAY ENGINE START & UNDO
  // ----------------------------------------------------
  // Leaves any running game and shows the given wizard step.
  const openEngineSetup = (step: EngineSetupStep) => {
    engineSessionRef.current += 1;
    setAnimatingEnginePiece(null);
    setIsEngineThinking(false);
    setEngineGameStarted(false);
    setEngineClock(null);
    engineClockRef.current = null;
    setGameResult(null);
    setDidPlayerResign(false);
    setDrawNotice(null);
    setIsDrawPending(false);
    setEngineSetupStep(step);
  };

  // Closing or leaving Practice Mode always clears all nested navigation and returns to Practice Home
  useEffect(() => {
    if (!isOpen) {
      handleReturnToPracticeHome();
    }
  }, [isOpen, handleReturnToPracticeHome]);

  // On unmount, clear any practice-related storage to guarantee a clean state on next load
  useEffect(() => {
    return () => {
      const practiceKeys = [
        'chess-openings-practice-state',
        'chess-openings-practice-active',
        'practice-mode-state',
        'practice-mode-subview',
        'practice-active-session',
      ];
      practiceKeys.forEach((key) => {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      });
    };
  }, []);

  const startNewEngineGame = useCallback((color: Color, timeControl: TimeControl) => {
    void prepareStockfish().catch(() => undefined);
    const chess = new Chess(START_FEN);
    setPlayerColor(color);
    setEngineTimeControl(timeControl);
    setSelectedEngineTimeControlId(timeControl.id);
    setDrawNotice(null);
    setIsDrawPending(false);
    setEngineGameStarted(true);
    setEngineClock(timeControl.minutes === null
      ? null
      : { w: timeControl.minutes * 60_000, b: timeControl.minutes * 60_000 });
    engineClockRef.current = timeControl.minutes === null
      ? null
      : { w: timeControl.minutes * 60_000, b: timeControl.minutes * 60_000 };
    activeClockColorRef.current = 'w';
    lastClockTickRef.current = Date.now();
    reviewClassificationAbortRef.current?.abort();
    reviewClassificationAbortRef.current = null;
    setReviewClassifications([]);
    setReviewClassificationSummary(null);
    setIsClassifyingGame(false);
    setClassificationProgress(null);
    setClassificationError(null);
    setScreenshotError(null);
    setScreenshotInfo(null);
    setPendingPromotion(null);
    setIsCompletedGameReviewOpen(false);
    setCompletedGameReview(null);
    setReviewPlyIndex(0);
    setReviewPositionAnalysis(null);
    setBoardFen(START_FEN);
    setEngineGameHistory([]);
    setLastEngineMove(null);
    setGameResult(null);
    setDidPlayerResign(false);
    setSelectedSquare(null);
    setEngineEvalBar('0.00');
    setIsFlipped(color === 'b');

    if (color === 'b') {
      setIsEngineThinking(true);
      const thinkStartTime = Date.now();
      const currentSession = engineSessionRef.current;
      setTimeout(() => {
        void executeEngineMoveWithAnimation(
          START_FEN,
          timeControl,
          currentSession,
          thinkStartTime
        );
      }, 350);
    }
  }, [executeEngineMoveWithAnimation]);

  const handleResignEngineGame = () => {
    if (isDrawPending || gameResult) return;
    engineSessionRef.current += 1;
    setAnimatingEnginePiece(null);
    setIsEngineThinking(false);
    setSelectedSquare(null);
    setDidPlayerResign(true);
    setGameResult('engine');
  };

  // Number of plies that must stay on the board so the player is back on move after a takeback.
  // White starts from 0 plies; as Black the engine's opening move (1 ply) is always kept.
  const takebackFloor = playerColor === 'w' ? 0 : 1;

  const canTakeback =
    engineGameStarted && !gameResult && !isEngineThinking && animatingEnginePiece === null && engineGameHistory.length > takebackFloor &&
    currentTurn === playerColor;

  const handleUndoMoveEngine = () => {
    if (!canTakeback) return;
    try {
      // Take back the engine's reply and the player's move before it (2 plies), never past the floor.
      const keep = Math.max(takebackFloor, engineGameHistory.length - 2);
      const historyToKeep = engineGameHistory.slice(0, keep);
      const chess = new Chess(START_FEN);
      for (const m of historyToKeep) {
        chess.move(m.san);
      }
      setBoardFen(chess.fen());
      setEngineGameHistory(historyToKeep);
      activeClockColorRef.current = chess.turn();
      lastClockTickRef.current = Date.now();
      const lastKept = historyToKeep[historyToKeep.length - 1];
      // It is the player's turn again, so the last kept ply is the engine's move.
      setLastEngineMove(lastKept ? { from: lastKept.from as Square, to: lastKept.to as Square } : null);
      setSelectedSquare(null);
      setDrawNotice(null);
      chessAudio.playMove();
    } catch {
      // fallback
    }
  };

  // Stockfish accepts a draw offer only when it is not clearly better and the game has developed.
  const handleOfferDraw = () => {
    if (!engineGameStarted || gameResult || isEngineThinking || isDrawPending || currentTurn !== playerColor) return;
    setSelectedSquare(null);
    if (engineGameHistory.length < 10) {
      setDrawNotice('Stockfish declined the draw: it is too early in the game.');
      return;
    }
    setIsDrawPending(true);
    setDrawNotice('Draw offered… Stockfish is considering it.');
    window.setTimeout(() => {
      setIsDrawPending(false);
      const engineColor: Color = playerColor === 'w' ? 'b' : 'w';
      const whiteEval = /M/.test(engineEvalBar) ? (engineEvalBar.startsWith('-') ? -99 : 99) : parseFloat(engineEvalBar);
      const engineEval = Number.isNaN(whiteEval) ? 0 : engineColor === 'w' ? whiteEval : -whiteEval;
      if (engineEval <= 0.3) {
        setDrawNotice(null);
        setGameResult('draw');
      } else {
        setDrawNotice('Stockfish declined the draw. It thinks it is better — play on!');
      }
    }, 800);
  };

  const handleAnalyzeCompletedGame = async () => {
    const chess = new Chess(START_FEN);
    const fenHistory = [START_FEN];
    const moves: EngineGameMove[] = [];
    const explanations: (MoveExplanationItem | null)[] = [];
    const movesToClassify: MoveToClassifyInput[] = [];

    try {
      for (let i = 0; i < engineGameHistory.length; i++) {
        const move = engineGameHistory[i];
        const fenBeforeMove = chess.fen();
        const moverColor = chess.turn();
        const playedMove = chess.move(move.san);
        const fenAfterMove = chess.fen();
        moves.push({ san: playedMove.san, from: playedMove.from, to: playedMove.to });
        explanations.push(explainPlayedMove(fenBeforeMove, playedMove.san));
        fenHistory.push(fenAfterMove);
        movesToClassify.push({
          ply: i + 1,
          moveNumber: Math.floor(i / 2) + 1,
          color: moverColor,
          san: playedMove.san,
          from: playedMove.from as Square,
          to: playedMove.to as Square,
          fenBefore: fenBeforeMove,
          fenAfter: fenAfterMove,
          isUserMove: moverColor === playerColor,
        });
      }
    } catch {
      setAnalysisError('Could not replay the completed game for analysis.');
      return;
    }

    reviewClassificationAbortRef.current?.abort();
    const controller = new AbortController();
    reviewClassificationAbortRef.current = controller;

    setCompletedGameReview({ moves, fens: fenHistory, explanations, playerColor });
    setIsCompletedGameReviewOpen(true);
    setReviewPlyIndex(0);
    setReviewPositionAnalysis(null);
    setReviewAnalysisError(null);
    setReviewClassifications([]);
    setReviewClassificationSummary(null);
    setClassificationError(null);
    setIsClassifyingGame(true);
    setClassificationProgress({ completed: 0, total: movesToClassify.length });

    try {
      const report = await analyzeMovesWithClassification(movesToClassify, {
        signal: controller.signal,
        onProgress: (completed, total) => {
          if (!controller.signal.aborted) {
            setClassificationProgress({ completed, total });
          }
        },
      });
      if (!controller.signal.aborted) {
        setReviewClassifications(report.moves);
        setReviewClassificationSummary(report.summary);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setClassificationError(
          err instanceof Error
            ? err.message
            : 'Could not complete engine move classification for this game.'
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsClassifyingGame(false);
      }
    }
  };

  const handleReviewNavigation = (direction: -1 | 1) => {
    if (!completedGameReview) return;
    setReviewPlyIndex((current) => Math.max(0, Math.min(completedGameReview.moves.length, current + direction)));
  };

  const handleReviewPlayAgain = () => {
    setIsCompletedGameReviewOpen(false);
    setActiveTab('play_engine');
    openEngineSetup('time');
  };

  const handleExitCompletedGameReview = () => {
    reviewClassificationAbortRef.current?.abort();
    reviewClassificationAbortRef.current = null;
    setReviewClassifications([]);
    setReviewClassificationSummary(null);
    setIsClassifyingGame(false);
    setClassificationProgress(null);
    setClassificationError(null);
    setScreenshotError(null);
    setScreenshotInfo(null);
    setPendingPromotion(null);
    setIsCompletedGameReviewOpen(false);
    setCompletedGameReview(null);
    setReviewPlyIndex(0);
    setReviewPositionAnalysis(null);
    setReviewAnalysisError(null);
    setEngineGameHistory([]);
    setLastEngineMove(null);
    setGameResult(null);
    setDidPlayerResign(false);
    setEngineEvalBar('0.00');
    setEngineAnalysis(null);
    setAnalysisError(null);
    setIsAnalysisMode(false);
    setAnalyzedBaseFen(null);
    setAnalysisMoveHistory([]);
    setAnalysisFenHistory([]);
    setPreviewFen(null);
    setActiveExplanationIndex(null);
    setSelectedSquare(null);
    setIsEngineThinking(false);
    setBoardFen(START_FEN);
    setCustomFenInput(START_FEN);
    setActiveTab('play_engine');
    onClose();
  };

  const renderReviewMoveControls = (idPrefix: string) => (
    <div className="flex items-center justify-center gap-3">
      <button
        id={`${idPrefix}-previous-move`}
        type="button"
        onClick={() => handleReviewNavigation(-1)}
        disabled={reviewPlyIndex === 0}
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ChevronLeft className="h-4 w-4" />
        Previous Move
      </button>
      <span className="min-w-24 text-center font-mono text-xs text-zinc-400">
        Move {reviewPlyIndex} / {completedGameReview?.moves.length ?? 0}
      </span>
      <button
        id={`${idPrefix}-next-move`}
        type="button"
        onClick={() => handleReviewNavigation(1)}
        disabled={!completedGameReview || reviewPlyIndex === completedGameReview.moves.length}
        className="inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-500 px-4 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Next Move
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );

  const renderAnimatingPiece = () => {
    if (!animatingEnginePiece) return null;
    const fromCoords = getGridCoords(animatingEnginePiece.from, isFlipped);
    const toCoords = getGridCoords(animatingEnginePiece.to, isFlipped);
    const dx = (toCoords.col - fromCoords.col) * 100;
    const dy = (toCoords.row - fromCoords.row) * 100;

    const sec = animatingEnginePiece.secondaryPiece;
    const secFrom = sec ? getGridCoords(sec.from, isFlipped) : null;
    const secTo = sec ? getGridCoords(sec.to, isFlipped) : null;
    const secDx = sec && secFrom && secTo ? (secTo.col - secFrom.col) * 100 : 0;
    const secDy = sec && secFrom && secTo ? (secTo.row - secFrom.row) * 100 : 0;

    return (
      <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
        <div
          className="absolute flex items-center justify-center p-0.5"
          style={{
            width: '12.5%',
            height: '12.5%',
            left: `${fromCoords.col * 12.5}%`,
            top: `${fromCoords.row * 12.5}%`,
            transform: animatingEnginePiece.isMoving
              ? `translate3d(${dx}%, ${dy}%, 0)`
              : 'translate3d(0, 0, 0)',
            transition: animatingEnginePiece.isMoving
              ? 'transform 420ms cubic-bezier(0.25, 1, 0.5, 1)'
              : 'none',
            willChange: 'transform',
          }}
        >
          <ChessPiece type={animatingEnginePiece.piece.type} color={animatingEnginePiece.piece.color} />
        </div>
        {sec && secFrom && secTo && (
          <div
            className="absolute flex items-center justify-center p-0.5"
            style={{
              width: '12.5%',
              height: '12.5%',
              left: `${secFrom.col * 12.5}%`,
              top: `${secFrom.row * 12.5}%`,
              transform: animatingEnginePiece.isMoving
                ? `translate3d(${secDx}%, ${secDy}%, 0)`
                : 'translate3d(0, 0, 0)',
              transition: animatingEnginePiece.isMoving
                ? 'transform 420ms cubic-bezier(0.25, 1, 0.5, 1)'
                : 'none',
              willChange: 'transform',
            }}
          >
            <ChessPiece type={sec.piece.type} color={sec.piece.color} />
          </div>
        )}
      </div>
    );
  };

  if (!isOpen) return null;

  return (
    <>
    <div
      id="practice-mode-modal-backdrop"
      className={`fixed inset-0 z-50 flex items-center justify-center animate-fadeIn ${
        isEngineBoardFullscreen
          ? 'overflow-hidden bg-[#0b0d12]/95 backdrop-blur-md p-1 sm:p-3'
          : 'overflow-y-auto bg-black/85 p-2 backdrop-blur-md sm:p-4'
      }`}
      onClick={onClose}
    >
      <div
        id="practice-mode-container"
        className={`relative flex flex-col overflow-hidden bg-[#13151e] shadow-2xl shadow-cyan-950/40 ${
          isEngineBoardFullscreen
            ? 'h-[100dvh] max-h-[100dvh] w-full max-w-4xl rounded-xl border border-zinc-800 sm:rounded-2xl'
            : 'my-auto max-h-[92vh] w-full max-w-4xl rounded-2xl border border-cyan-500/40'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Decorative Accent Line */}
        {!isEngineBoardFullscreen && (
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-500 via-emerald-400 to-amber-500" />
        )}

        {/* Modal Top Header */}
        <div id="practice-mode-header" className={`flex shrink-0 items-center justify-between border-b border-zinc-800/80 bg-gradient-to-r from-[#181a24] via-[#141620] to-[#10121a] ${isEngineBoardFullscreen ? 'px-3 py-2' : 'px-5 py-3'}`}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-zinc-950 flex items-center justify-center shadow-lg shadow-cyan-500/20 font-bold">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-zinc-100 flex items-center gap-2">
                  Practice Mode
                </h2>
                {activeTab === 'play_engine' && engineGameStarted && (
                  <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                    <Flame className="w-3 h-3 text-cyan-400 fill-current" />
                    <span>Stockfish Level {engineLevel}</span>
                    <span className="text-zinc-400 font-mono">({getEloForLevel(engineLevel).elo} Elo)</span>
                  </div>
                )}
              </div>
              <p className={`text-xs text-zinc-400 ${isEngineBoardFullscreen ? 'hidden' : 'hidden sm:block'}`}>
                {activeTab === 'home'
                  ? 'Choose a practice mode to train your repertoire, play engine matches, or solve tactics'
                  : activeTab === 'play_engine'
                  ? 'Interactive Chess Engine Practice & Match'
                  : activeTab === 'explorer'
                  ? 'Interactive Opening Explorer & Statistics'
                  : activeTab === 'puzzles'
                  ? 'Opening Tactical Puzzles'
                  : 'Interactive Playable Board with Board Editor & Engine Analysis'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {(isEngineBoardFullscreen || activeTab === 'editor' || activeTab === 'explorer') && (
              <button
                id="btn-flip-practice-board"
                onClick={() => setIsFlipped((prev) => !prev)}
                title="Flip Board Perspective"
                className="p-2 rounded-lg bg-[#1a1d27] hover:bg-[#222533] border border-zinc-800 text-zinc-300 transition-colors cursor-pointer"
              >
                <Repeat className="w-4 h-4 text-cyan-400" />
              </button>
            )}
            {/* In-app Back button: returns to Practice Home from inside submodes, or exits to App Main Menu from Practice Home */}
            <button
              id="btn-practice-back-to-home"
              onClick={activeTab === 'home' ? onClose : handleReturnToPracticeHome}
              title={activeTab === 'home' ? 'Exit to Main Menu' : 'Back to Practice Home'}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-zinc-300 hover:text-white bg-[#1a1d27] hover:bg-zinc-700 border border-zinc-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{activeTab === 'home' ? 'Main Menu' : 'Practice Home'}</span>
            </button>
            <button
              id="btn-close-practice-modal"
              onClick={onClose}
              title="Close Practice Mode"
              className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 border border-zinc-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className={`flex flex-1 flex-col space-y-4 p-4 sm:p-5 ${isEngineBoardFullscreen && !gameResult ? 'min-h-0 overflow-hidden p-2 sm:p-3' : 'overflow-y-auto'}`}>
          {isCompletedGameReviewOpen && completedGameReview ? (
            <section aria-labelledby="completed-game-analysis-title" className="mx-auto flex w-full max-w-4xl flex-col gap-5 animate-fadeIn">
              <header className={`rounded-xl border p-4 text-center sm:p-5 ${
                gameResult === 'player'
                  ? 'border-emerald-400/50 bg-emerald-950/50'
                  : gameResult === 'engine'
                  ? 'border-rose-400/50 bg-rose-950/50'
                  : 'border-amber-300/40 bg-amber-950/40'
              }`}>
                <div className="flex items-center justify-center gap-3">
                  <Sparkles className={`h-6 w-6 ${gameResult === 'player' ? 'text-emerald-300' : gameResult === 'engine' ? 'text-rose-300' : 'text-amber-300'}`} />
                  <h2 id="completed-game-analysis-title" className={`text-xl font-black ${
                    gameResult === 'player' ? 'text-emerald-300' : gameResult === 'engine' ? 'text-rose-300' : 'text-amber-200'
                  }`}>
                    {gameResult === 'player' ? 'You Won!!' : gameResult === 'engine' ? 'Engine Won' : 'Game Draw'}
                  </h2>
                </div>
                <p className="mt-1 text-xs text-zinc-300">
                  Full game review · {completedGameReview.moves.length} half-moves · Stockfish Level {engineLevel}
                </p>
              </header>

              <MoveClassificationSummaryTable
                summary={reviewClassificationSummary}
                isLoading={isClassifyingGame}
                progress={classificationProgress}
                error={classificationError}
                title="Game Performance Summary"
                subtitle={`Your moves (${completedGameReview.playerColor === 'w' ? 'White' : 'Black'}) · Engine moves excluded`}
              />

              <div className="mx-auto w-full max-w-[540px]">
                <Chessboard
                  fen={completedGameReview.fens[reviewPlyIndex]}
                  flipped={isFlipped}
                  theme={boardTheme}
                  lastMove={reviewPlyIndex > 0 ? completedGameReview.moves[reviewPlyIndex - 1] : null}
                  moveClassification={
                    reviewPlyIndex > 0
                      ? reviewClassifications[reviewPlyIndex - 1]?.classification ?? null
                      : null
                  }
                  showMoveArrow={reviewPlyIndex > 0}
                  suggestedMoveArrow={
                    reviewPlyIndex > 0 &&
                    reviewClassifications[reviewPlyIndex - 1]?.coachFeedback.showBestMoveArrow &&
                    reviewClassifications[reviewPlyIndex - 1]?.bestMoveFrom &&
                    reviewClassifications[reviewPlyIndex - 1]?.bestMoveTo
                      ? {
                          from: reviewClassifications[reviewPlyIndex - 1].bestMoveFrom!,
                          to: reviewClassifications[reviewPlyIndex - 1].bestMoveTo!,
                        }
                      : null
                  }
                  interactive={false}
                />
              </div>

              {renderReviewMoveControls('analysis-board')}

              <section aria-live="polite" className="space-y-3 rounded-xl border border-zinc-800 bg-[#141720] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-zinc-100">
                        {reviewPlyIndex === 0
                          ? 'Starting Position'
                          : `Move ${completedGameReview.moves[reviewPlyIndex - 1]?.san ?? ''}`}
                      </h3>
                      {reviewPlyIndex > 0 && reviewClassifications[reviewPlyIndex - 1] && (
                        <MoveClassificationBadge
                          classification={reviewClassifications[reviewPlyIndex - 1].classification}
                        />
                      )}
                    </div>
                    {reviewPlyIndex > 0 && reviewClassifications[reviewPlyIndex - 1]?.movementDetails && (
                      <p
                        data-testid="active-move-piece-movement"
                        className="mt-1 text-xs font-semibold text-amber-200"
                      >
                        {reviewClassifications[reviewPlyIndex - 1].movementDetails.summaryText}
                        {reviewClassifications[reviewPlyIndex - 1].openingName
                          ? ` · ${reviewClassifications[reviewPlyIndex - 1].openingName}`
                          : ''}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-zinc-400">
                      {reviewPlyIndex === 0
                        ? 'The game begins from the standard starting position.'
                        : completedGameReview.explanations[reviewPlyIndex - 1]?.explanation ?? 'Position after this move.'}
                    </p>
                  </div>
                  <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">Position Evaluation</div>
                    <div className="font-mono text-lg font-black text-cyan-200">
                      {isReviewAnalysisLoading
                        ? '…'
                        : reviewPositionAnalysis?.evalScore ??
                          (reviewPlyIndex > 0 ? reviewClassifications[reviewPlyIndex - 1]?.evalAfterLabel : undefined) ??
                          '--'}
                    </div>
                  </div>
                </div>

                {reviewPlyIndex > 0 && reviewClassifications[reviewPlyIndex - 1] && (
                  <CoachFeedbackCard classified={reviewClassifications[reviewPlyIndex - 1]} />
                )}

                {reviewPlyIndex > 0 && completedGameReview.explanations[reviewPlyIndex - 1] && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-amber-300">
                        {completedGameReview.explanations[reviewPlyIndex - 1]?.moveNumber}.
                        {completedGameReview.explanations[reviewPlyIndex - 1]?.color === 'Black' ? '..' : ''}
                        {' '}{completedGameReview.explanations[reviewPlyIndex - 1]?.san}
                      </span>
                      {reviewClassifications[reviewPlyIndex - 1] && (
                        <MoveClassificationBadge
                          classification={reviewClassifications[reviewPlyIndex - 1].classification}
                          compact
                        />
                      )}
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        {completedGameReview.explanations[reviewPlyIndex - 1]?.tacticalConcept}
                      </span>
                      {reviewClassifications[reviewPlyIndex - 1]?.bestMoveSan &&
                        reviewClassifications[reviewPlyIndex - 1].bestMoveSan !==
                          completedGameReview.moves[reviewPlyIndex - 1]?.san && (
                          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                            Best: {reviewClassifications[reviewPlyIndex - 1].bestMoveSan}
                          </span>
                        )}
                    </div>
                    <p className="text-sm leading-relaxed text-zinc-200">
                      {completedGameReview.explanations[reviewPlyIndex - 1]?.explanation}
                    </p>
                    <p className="text-xs leading-relaxed text-cyan-200/80">
                      Idea: {completedGameReview.explanations[reviewPlyIndex - 1]?.threatOrIdea}
                    </p>
                  </div>
                )}

                {reviewPositionAnalysis?.thoroughAssessment && (
                  <p className="rounded-lg bg-black/20 p-3 text-xs leading-relaxed text-zinc-300">
                    {reviewPositionAnalysis.thoroughAssessment.overallSummary}
                  </p>
                )}
                {reviewAnalysisError && <p role="alert" className="text-xs text-rose-300">{reviewAnalysisError}</p>}
              </section>

              {renderReviewMoveControls('analysis-explanation')}

              <section aria-labelledby="full-game-review-title" className="space-y-3">
                <h3 id="full-game-review-title" className="text-sm font-bold uppercase tracking-wider text-zinc-300">
                  Full Game Review
                </h3>
                <div className="space-y-2">
                  {completedGameReview.moves.map((move, index) => {
                    const explanation = completedGameReview.explanations[index];
                    const classified = reviewClassifications[index];
                    const isUserPly = (index % 2 === 0 ? 'w' : 'b') === completedGameReview.playerColor;
                    const isActive = reviewPlyIndex === index + 1;
                    return (
                      <button
                        key={`${move.san}-${index}`}
                        type="button"
                        onClick={() => setReviewPlyIndex(index + 1)}
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${
                          isActive ? 'border-cyan-400/70 bg-cyan-950/35' : 'border-zinc-800 bg-[#11141c] hover:border-zinc-600'
                        }`}
                      >
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-cyan-300">
                              {Math.floor(index / 2) + 1}{index % 2 === 1 ? '...' : '.'} {move.san}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isUserPly
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                              }`}
                            >
                              {isUserPly ? 'You' : 'Engine'}
                            </span>
                            {classified && (
                              <MoveClassificationBadge
                                classification={classified.classification}
                                compact
                              />
                            )}
                            {explanation && <span className="text-[10px] font-semibold text-amber-300">{explanation.tacticalConcept}</span>}
                          </span>
                            {classified && (
                              <span className="font-mono text-[11px] font-bold text-zinc-400">
                                {classified.evalAfterLabel}
                              </span>
                            )}
                          </span>
                          {classified?.movementDetails && (
                            <span className="mt-1 block text-[11px] font-semibold text-amber-200/90">
                              {classified.movementDetails.summaryText}
                            </span>
                          )}
                          {explanation && <span className="mt-1 block text-xs leading-relaxed text-zinc-300">{explanation.explanation}</span>}
                        {explanation && <span className="mt-1 block text-[11px] leading-relaxed text-zinc-500">Idea: {explanation.threatOrIdea}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="flex flex-col justify-center gap-2 border-t border-zinc-800 pt-4 sm:flex-row">
                <button
                  id="btn-analysis-play-again"
                  type="button"
                  onClick={handleReviewPlayAgain}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-amber-300 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  Play Again
                </button>
                <button
                  id="btn-analysis-exit-menu"
                  type="button"
                  onClick={handleReturnToPracticeHome}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-600 bg-zinc-800 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition-colors hover:bg-zinc-700 cursor-pointer"
                >
                  <Home className="h-4 w-4" />
                  Practice Home
                </button>
              </div>
            </section>
          ) : activeTab === 'home' ? (
            <div id="practice-home-dashboard" className="mx-auto w-full max-w-4xl py-2 sm:py-5 animate-fadeIn space-y-6">
              <div className="text-center space-y-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  Practice &amp; Training Hub
                </span>
                <h3 className="text-2xl font-black text-zinc-100 sm:text-3xl">
                  Select Practice Option
                </h3>
                <p className="text-xs sm:text-sm text-zinc-400 max-w-lg mx-auto leading-relaxed">
                  Choose an option below to play engine matches, explore opening book moves &amp; statistics, solve tactical puzzles, or analyze positions.
                </p>
              </div>

              {/* 4 Interactive Practice Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {/* 1. Play Against Engine */}
                <button
                  type="button"
                  id="practice-home-card-play-engine"
                  onClick={() => handleTabChange('play_engine')}
                  className="group relative flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#1a1824] via-[#161722] to-[#12131c] p-5 text-left transition-all hover:-translate-y-1 hover:border-amber-400/70 hover:shadow-xl hover:shadow-amber-500/10 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-400 group-hover:scale-105 transition-transform shadow-md shadow-amber-950/30">
                        <Swords className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                        Levels 1–18
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-white group-hover:text-amber-300 transition-colors">
                      Play Against Engine
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Play practice matches against Stockfish across 18 difficulty levels with custom timers, clocks, and full game analysis.
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-amber-400">
                    <span>Play Engine Match</span>
                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>

                {/* 2. Opening Explorer */}
                <button
                  type="button"
                  id="practice-home-card-explorer"
                  onClick={() => handleTabChange('explorer')}
                  className="group relative flex flex-col justify-between rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-[#141d1a] via-[#121918] to-[#0f1414] p-5 text-left transition-all hover:-translate-y-1 hover:border-emerald-400/70 hover:shadow-xl hover:shadow-emerald-500/10 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-400 group-hover:scale-105 transition-transform shadow-md shadow-emerald-950/30">
                        <Compass className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                        Master Stats
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-white group-hover:text-emerald-300 transition-colors">
                      Opening Explorer
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Browse opening master games, explore win rates and statistics from Chess.com, Lichess, and Master games.
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                    <span>Explore Openings</span>
                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>

                {/* 3. Opening Puzzles */}
                <button
                  type="button"
                  id="practice-home-card-puzzles"
                  onClick={() => handleTabChange('puzzles')}
                  className="group relative flex flex-col justify-between rounded-2xl border border-purple-500/30 bg-gradient-to-br from-[#1a1526] via-[#161220] to-[#120f1a] p-5 text-left transition-all hover:-translate-y-1 hover:border-purple-400/70 hover:shadow-xl hover:shadow-purple-500/10 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-purple-400/40 bg-purple-500/15 text-purple-400 group-hover:scale-105 transition-transform shadow-md shadow-purple-950/30">
                        <Puzzle className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-purple-500/30 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-bold text-purple-300 uppercase tracking-wider">
                        Tactics Training
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-white group-hover:text-purple-300 transition-colors">
                      Puzzles
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Solve curated tactical puzzles for your variations. Train pattern recognition and master tactical calculation.
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-purple-400">
                    <span>Solve Puzzles</span>
                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>

                {/* 4. Board Editor & Free Analysis */}
                <button
                  type="button"
                  id="practice-home-card-editor"
                  onClick={() => handleTabChange('editor')}
                  className="group relative flex flex-col justify-between rounded-2xl border border-cyan-500/30 bg-gradient-to-br from-[#121c26] via-[#101720] to-[#0d131a] p-5 text-left transition-all hover:-translate-y-1 hover:border-cyan-400/70 hover:shadow-xl hover:shadow-cyan-500/10 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-400 group-hover:scale-105 transition-transform shadow-md shadow-cyan-950/30">
                        <Sliders className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-bold text-cyan-300 uppercase tracking-wider">
                        Interactive Setup
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-white group-hover:text-cyan-300 transition-colors">
                      Board Editor &amp; Analysis
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Set up custom positions, paste FENs, place pieces, and evaluate positions using real-time Stockfish engine calculations.
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-cyan-400">
                    <span>Open Board Editor</span>
                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>

                {/* 5. Solo Chess (Local Two-Player Mode) */}
                <button
                  type="button"
                  id="practice-home-card-solo-chess"
                  onClick={() => handleTabChange('solo')}
                  className="group relative flex flex-col justify-between rounded-2xl border border-rose-500/30 bg-gradient-to-br from-[#231420] via-[#191422] to-[#12121b] p-5 text-left transition-all hover:-translate-y-1 hover:border-rose-400/70 hover:shadow-xl hover:shadow-rose-500/10 cursor-pointer sm:col-span-2"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/15 text-rose-400 group-hover:scale-105 transition-transform shadow-md shadow-rose-950/30">
                        <Users className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[10px] font-bold text-rose-300 uppercase tracking-wider">
                        Local 2-Player • Rotational Board
                      </span>
                    </div>
                    <h4 className="text-lg font-black text-white group-hover:text-rose-300 transition-colors">
                      Solo Chess
                    </h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Play local two-player chess on the same device with optional automatic 180° board rotation after every move, draw offers, resignations, and separate post-game move analysis for both players.
                    </p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5 text-xs font-bold text-rose-400">
                    <span>Play Solo Chess</span>
                    <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>
              </div>
            </div>
          ) : (
          <>
          {/* Top Board & Status Layout (Used for Board Editor & Opening Explorer) */}
          <div className={`flex flex-col items-center justify-center gap-5 ${activeTab === 'play_engine' || activeTab === 'solo' || (activeTab === 'puzzles' && !isPuzzleActive) || (activeTab === 'editor' && editorSubMode === 'pgn') ? 'hidden' : 'lg:flex-row lg:items-start'}`}>
            {/* Left Column: Board + Dedicated Bottom-of-Board FEN Bar */}
            <div className="flex flex-col items-center gap-2.5 w-full max-w-[380px] sm:max-w-[420px]">
              {previewFen && (
                <div className="w-full px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-between text-xs text-amber-200 shadow-md">
                  <div className="flex items-center gap-2 font-semibold">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>
                      Previewing Move {activeExplanationIndex !== null ? `#${activeExplanationIndex + 1}` : ''} on Board
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewFen(null);
                      setActiveExplanationIndex(null);
                    }}
                    className="text-[11px] font-bold px-2.5 py-1 rounded bg-amber-500/30 hover:bg-amber-500/50 text-amber-100 cursor-pointer transition-colors"
                  >
                    Reset View
                  </button>
                </div>
              )}

              {/* The Fully Playable Chessboard */}
              <div
                ref={practiceBoardRef}
                className="relative aspect-square w-full select-none touch-none overflow-hidden rounded-xl border-4 border-zinc-800/90 shadow-2xl shrink-0"
              >
              <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                {(isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]).map((r) =>
                  (isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]).map((c) => {
                    const piece = boardMatrix[r][c];
                    const file = String.fromCharCode(97 + c);
                    const rank = 8 - r;
                    const square = `${file}${rank}` as Square;
                    const isLight = (r + c) % 2 === 0;
                    const squareColorClass = isLight ? currentTheme.lightSquare : currentTheme.darkSquare;

                    const isSelected = selectedSquare === square;
                    const isLegalDest = legalDestinations.includes(square);
                    const isBeingDragged = practiceDrag.dragState?.from === square;
                    const isDragHover =
                      practiceDrag.dragState &&
                      !practiceDrag.dragState.isReturning &&
                      practiceDrag.dragState.hoverSquare === square;
                    const isBestMoveSq =
                      engineAnalysis &&
                      (engineAnalysis.bestMoveFrom === square || engineAnalysis.bestMoveTo === square);

                    const isBestMoveFrom =
                      activeTab === 'editor' &&
                      isAnalysisMode &&
                      engineAnalysis?.bestMoveFrom === square;

                    const isBestMoveTo =
                      activeTab === 'editor' &&
                      isAnalysisMode &&
                      engineAnalysis?.bestMoveTo === square;

                    const isPopularFrom =
                      activeTab === 'explorer' &&
                      showPopularMoveOnBoard &&
                      popularMoveCoords?.fromSquare === square;

                    const isPopularTo =
                      activeTab === 'explorer' &&
                      showPopularMoveOnBoard &&
                      popularMoveCoords?.toSquare === square;
                    const isEngineMoveFrom =
                      activeTab === 'play_engine' && lastEngineMove?.from === square;
                    const isEngineMoveTo =
                      activeTab === 'play_engine' && lastEngineMove?.to === square;
                    const puzzleFeedbackClass =
                      activeTab === 'puzzles' &&
                      puzzleMoveFeedback &&
                      (puzzleMoveFeedback.from === square || puzzleMoveFeedback.to === square)
                        ? puzzleMoveFeedback.result === 'correct'
                          ? 'ring-2 ring-emerald-400 ring-inset bg-emerald-500/30'
                          : 'ring-2 ring-red-400 ring-inset bg-red-500/30'
                        : '';
                    const isCheckedKing = checkedKingSquare === square;
                    const isPieceHiddenForAnimation =
                      animatingEnginePiece &&
                      (animatingEnginePiece.from === square || animatingEnginePiece.secondaryPiece?.from === square);

                    return (
                      <div
                        key={square}
                        onPointerDown={(e) => {
                          if (piece && !isPieceHiddenForAnimation) {
                            practiceDrag.handlePiecePointerDown(e, square, piece);
                          }
                        }}
                        onClick={() => {
                          if (practiceDrag.shouldSuppressClick()) return;
                          if (activeTab === 'editor') handleSquareClickEditor(square);
                          else if (activeTab === 'explorer') handleSquareClickExplorer(square);
                          else if (activeTab === 'play_engine') handleSquareClickPlayEngine(square);
                          else if (activeTab === 'puzzles') handleSquareClickPuzzles(square);
                        }}
                        className={`relative flex items-center justify-center cursor-pointer transition-colors ${squareColorClass} ${
                          isSelected ? 'ring-4 ring-amber-400 ring-inset z-10' : ''
                        } ${
                          isDragHover ? 'ring-3 ring-amber-300/90 ring-inset z-10' : ''
                        } ${
                          isBestMoveFrom ? 'ring-2 ring-cyan-400 ring-inset bg-cyan-500/25' : ''
                        } ${
                          isBestMoveTo ? 'ring-2 ring-cyan-400 ring-inset bg-cyan-500/35' : ''
                        } ${isBestMoveSq && !isBestMoveFrom && !isBestMoveTo ? 'bg-cyan-500/20' : ''} ${
                          isPopularFrom ? 'ring-2 ring-emerald-400 ring-inset bg-emerald-500/20' : ''
                        } ${isPopularTo ? 'bg-emerald-500/25 ring-2 ring-emerald-400 ring-inset' : ''} ${
                          isEngineMoveFrom ? 'engine-move-origin' : ''
                        } ${isEngineMoveTo ? 'engine-move-target' : ''} ${
                          puzzleFeedbackClass
                        } ${
                          isCheckedKing ? 'engine-checked-king' : ''
                        }`}
                      >
                        {/* Piece Display */}
                        {piece && !isPieceHiddenForAnimation && (
                          <div
                            className={`w-full h-full p-0.5 pointer-events-none transition-opacity ${
                              isBeingDragged ? 'opacity-20 scale-90' : ''
                            }`}
                          >
                            <ChessPiece type={piece.type} color={piece.color} />
                          </div>
                        )}

                        {isCheckedKing && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 z-20 bg-red-500/55 ring-4 ring-inset ring-red-200/90"
                          />
                        )}

                        {/* Playable Move Indicator: Legal Move Dot or Capture Ring */}
                        {isLegalDest && (
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                            {piece ? (
                              <div className="w-full h-full border-4 border-amber-400/90 rounded-full" />
                            ) : (
                              <div className="w-3.5 h-3.5 rounded-full bg-amber-400/90 shadow-md ring-2 ring-black/40" />
                            )}
                          </div>
                        )}

                        {/* Destination Indicator Badge for Stockfish Suggested Move in Analysis Mode */}
                        {isBestMoveTo && !isSelected && !isLegalDest && (
                          <div className="absolute top-0.5 right-0.5 z-20 pointer-events-none">
                            <span className="px-1 py-0.5 rounded text-[8px] font-mono font-bold bg-cyan-500 text-zinc-950 shadow-sm flex items-center gap-0.5">
                              ⚡ {engineAnalysis?.bestMoveSan}
                            </span>
                          </div>
                        )}

                        {/* Destination Indicator Badge for Most Popular Move in Explorer */}
                        {isPopularTo && !isSelected && !isLegalDest && (
                          <div className="absolute top-0.5 right-0.5 z-20 pointer-events-none">
                            <span className="px-1 py-0.5 rounded text-[8px] font-mono font-bold bg-emerald-600 text-white shadow-sm flex items-center gap-0.5">
                              ★ {popularMoveCoords?.san}
                            </span>
                          </div>
                        )}

                        {/* Coordinate labels */}
                        {c === (isFlipped ? 7 : 0) && (
                          <span
                            className={`absolute top-0.5 left-1 text-[9px] font-bold font-mono select-none ${
                              isLight
                                ? currentTheme.coordinateLight || 'text-zinc-700'
                                : currentTheme.coordinateDark || 'text-zinc-200'
                            }`}
                          >
                            {rank}
                          </span>
                        )}
                        {r === (isFlipped ? 0 : 7) && (
                          <span
                            className={`absolute bottom-0.5 right-1 text-[9px] font-bold font-mono select-none ${
                              isLight
                                ? currentTheme.coordinateLight || 'text-zinc-700'
                                : currentTheme.coordinateDark || 'text-zinc-200'
                            }`}
                          >
                            {file}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Visual Directional Arrow for Most Popular Move in Opening Explorer */}
              {activeTab === 'explorer' && showPopularMoveOnBoard && popularMoveCoords && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none z-20"
                  viewBox="0 0 100 100"
                >
                  <defs>
                    <marker
                      id="popular-move-arrowhead"
                      markerWidth="6"
                      markerHeight="6"
                      refX="4.5"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M 0 0.8 L 5.5 3 L 0 5.2 z" fill="#10b981" />
                    </marker>
                  </defs>
                  <line
                    x1={`${popularMoveCoords.fromX}`}
                    y1={`${popularMoveCoords.fromY}`}
                    x2={`${popularMoveCoords.toX}`}
                    y2={`${popularMoveCoords.toY}`}
                    stroke="#10b981"
                    strokeWidth="2.4"
                    strokeOpacity="0.85"
                    strokeLinecap="round"
                    markerEnd="url(#popular-move-arrowhead)"
                  />
                </svg>
              )}

              {/* Visual Directional Arrow for Stockfish Suggested Move in Board Editor Analysis Mode */}
              {activeTab === 'editor' && isAnalysisMode && suggestedMoveCoords && (
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none z-20"
                  viewBox="0 0 100 100"
                >
                  <defs>
                    <marker
                      id="suggested-move-arrowhead"
                      markerWidth="6"
                      markerHeight="6"
                      refX="4.5"
                      refY="3"
                      orient="auto"
                    >
                      <path d="M 0 0.8 L 5.5 3 L 0 5.2 z" fill="#06b6d4" />
                    </marker>
                  </defs>
                  <line
                    x1={`${suggestedMoveCoords.fromX}`}
                    y1={`${suggestedMoveCoords.fromY}`}
                    x2={`${suggestedMoveCoords.toX}`}
                    y2={`${suggestedMoveCoords.toY}`}
                    stroke="#06b6d4"
                    strokeWidth="2.5"
                    strokeOpacity="0.9"
                    strokeLinecap="round"
                    markerEnd="url(#suggested-move-arrowhead)"
                  />
                </svg>
              )}

              {/* Moving Engine Piece Animation Layer */}
              {renderAnimatingPiece()}

              {/* Chess.com-style Floating Dragged Piece Layer */}
              {practiceDrag.dragState && (
                <div
                  ref={practiceDrag.floatingRef}
                  data-testid="practice-floating-drag-piece"
                  aria-hidden="true"
                  style={{
                    width: `${practiceDrag.dragState.squareSize}px`,
                    height: `${practiceDrag.dragState.squareSize}px`,
                    willChange: 'transform',
                  }}
                  className="pointer-events-none absolute left-0 top-0 z-50 flex items-center justify-center p-0.5 drop-shadow-[0_14px_20px_rgba(0,0,0,0.55)]"
                >
                  <ChessPiece
                    type={practiceDrag.dragState.piece.type}
                    color={practiceDrag.dragState.piece.color}
                  />
                </div>
              )}

              {/* Pawn Promotion Picker */}
              {renderPromotionPicker()}

            </div>

            {/* Bottom of the Board in Board Editor: Dedicated Copy FEN Bar for Uploading to AI */}
            {activeTab === 'editor' && (
              <div
                id="board-editor-bottom-fen-bar"
                className="w-full p-3 rounded-xl bg-[#141724] border border-cyan-500/40 shadow-xl space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Copy className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                      Board FEN Position
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-400">Copy & upload to AI assistant</span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    title={boardFen}
                    className="flex-1 bg-black/60 border border-zinc-700/80 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-cyan-200 truncate select-all"
                  >
                    {boardFen}
                  </div>
                  <button
                    id="btn-bottom-copy-fen"
                    type="button"
                    onClick={handleCopyFen}
                    title="Copy FEN to clipboard"
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 cursor-pointer ${
                      copiedFen
                        ? 'bg-emerald-500 text-zinc-950 font-black shadow-md shadow-emerald-500/30'
                        : 'bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-bold shadow-md shadow-cyan-500/20'
                    }`}
                  >
                    {copiedFen ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-zinc-950" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-zinc-950" />
                        <span>Copy FEN</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
                  <p className="text-[10px] text-zinc-400">
                    Upload FEN to AI to get instant Grandmaster explanations
                  </p>
                  <button
                    id="btn-bottom-upload-fen-ai"
                    type="button"
                    onClick={() => {
                      handleCopyFen();
                      if (onOpenChatAiWithFen) {
                        onOpenChatAiWithFen(boardFen);
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-zinc-950 text-[11px] font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                    title="Send this FEN directly to Chat with AI"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-zinc-950" />
                    <span>Upload FEN to AI</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Status Sidebar */}
            <div className={`${activeTab === 'play_engine' || activeTab === 'puzzles' ? 'hidden ' : ''}flex w-full flex-col gap-3 lg:w-72`}>
              <div className="p-3.5 rounded-xl bg-[#181a24] border border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Board Status
                  </span>
                  {activeTab === 'editor' && isAnalysisMode ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      <span>Analysis Play (Locked)</span>
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Playable Board
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Side to move:</span>
                  <span className="font-bold text-zinc-100 flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full border ${
                        currentTurn === 'w' ? 'bg-white border-zinc-400' : 'bg-zinc-950 border-zinc-600'
                      }`}
                    />
                    {currentTurn === 'w' ? 'White to play' : 'Black to play'}
                  </span>
                </div>

                {activeTab === 'editor' && (
                  <div className="space-y-2 pt-1 border-t border-zinc-800/80">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Current Mode:</span>
                      <span className="font-semibold text-cyan-300 flex items-center gap-1">
                        {isAnalysisMode ? (
                          <span className="text-cyan-300 flex items-center gap-1">
                            <Lock className="w-3 h-3 text-cyan-400" />
                            <span>Playable (Editing Locked)</span>
                          </span>
                        ) : selectedTool === 'move' ? (
                          <>
                            <MousePointer className="w-3 h-3 text-emerald-400" />
                            <span>Move & Play Pieces</span>
                          </>
                        ) : selectedTool === 'trash' ? (
                          <>
                            <Trash2 className="w-3 h-3 text-red-400" />
                            <span>Erase Mode</span>
                          </>
                        ) : (
                          <>
                            <Layers className="w-3 h-3 text-cyan-400" />
                            <span>Placing {selectedTool}</span>
                          </>
                        )}
                      </span>
                    </div>

                    {isAnalysisMode && engineAnalysis && (
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-zinc-800/50">
                        <span className="text-zinc-400">Engine Suggestion:</span>
                        <button
                          type="button"
                          onClick={handlePlaySuggestedMove}
                          disabled={isAnalyzing}
                          className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-amber-300 font-mono font-bold border border-amber-500/50 flex items-center gap-1.5 text-xs cursor-pointer shadow-sm disabled:opacity-40 transition-all"
                          title={`Click to play ${engineAnalysis.bestMoveSan} on the board`}
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Play {engineAnalysis.bestMoveSan}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'play_engine' && (
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-zinc-800/80">
                    <span className="text-zinc-400">Evaluation:</span>
                    <span className="font-mono font-bold text-amber-400">{engineEvalBar}</span>
                  </div>
                )}

                {activeTab === 'explorer' && (
                  <div className="pt-2 border-t border-zinc-800/80 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 shrink-0">Opening:</span>
                      <span className="font-bold text-emerald-400 text-right truncate" title={identifiedOpening.openingName}>
                        {identifiedOpening.openingName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-400 shrink-0">Variation:</span>
                      <span className="font-bold text-amber-300 text-right truncate" title={identifiedOpening.variationName}>
                        {identifiedOpening.variationName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">ECO Code:</span>
                      <span className="font-mono font-bold text-cyan-300">
                        {identifiedOpening.eco}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <span>Moves Count:</span>
                      <span>{explorerMoveHistory.length} ply ({Math.ceil(explorerMoveHistory.length / 2)} moves)</span>
                    </div>

                    {mostPopularMove && (
                      <div className="pt-2 border-t border-zinc-800/80 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-zinc-400 flex items-center gap-1 font-semibold">
                            <Flame className="w-3.5 h-3.5 text-amber-400" />
                            <span>Popular Move:</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleExplorerMoveSelect(mostPopularMove.san)}
                            className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold font-mono border border-amber-500/40 flex items-center gap-1 transition-colors cursor-pointer"
                            title={`Click to play popular move ${mostPopularMove.san}`}
                          >
                            <span>{mostPopularMove.san}</span>
                            <span className="text-[10px] text-amber-400/80">({mostPopularMove.popularityPct}%)</span>
                          </button>
                        </div>
                        <div className="text-[10px] text-zinc-400 text-right">
                          {mostPopularMove.gamesCount.toLocaleString()} games played
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Game Result Card for Play Engine */}
              {/* Mode Context Hint */}
              <div className="p-3 rounded-xl bg-[#151722] border border-zinc-800/80 text-[11px] text-zinc-400 leading-relaxed">
                {activeTab === 'editor' && (
                  <p>
                    <strong className="text-emerald-400">Playable Board:</strong> Click any piece to move it on the board! Use the palette below to place or clear pieces, and click the <strong className="text-cyan-400">Stockfish Engine Icon</strong> to analyze.
                  </p>
                )}
                {activeTab === 'explorer' && (
                  <p>
                    <strong className="text-emerald-400">Opening Explorer:</strong> Make moves on the board or click variations in the table to explore real master games on <strong className="text-zinc-200">Chess.com</strong> and <strong className="text-zinc-200">Lichess</strong>.
                  </p>
                )}
                {activeTab === 'play_engine' && (
                  <p>
                    <strong className="text-amber-400">Play Stockfish:</strong> Play full games against the Stockfish engine. Strength follows the selected level.
                  </p>
                )}
                {activeTab === 'puzzles' && (
                  <p>
                    <strong className="text-purple-400">Opening Puzzles:</strong> 200 tactical puzzles per variation for every opening! Solve forks, pins, skewers, Greek gifts, and mating attacks with real-time feedback.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* ==================================================== */}
          {/* THE OPTIONS UNDER THE BOARD */}
          {/* ==================================================== */}
          <div className={`space-y-4 ${activeTab === 'play_engine' ? '' : 'border-t border-zinc-800 pt-2'}`}>
            {/* Main Tabs Selection (5 Modes including Practice Home) */}
            {activeTab !== 'home' && activeTab !== 'play_engine' && !(activeTab === 'puzzles' && isPuzzleActive) && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1 p-1 rounded-xl bg-[#10121a] border border-zinc-800/80 max-w-4xl mx-auto">
              <button
                id="tab-btn-practice-home"
                type="button"
                onClick={handleReturnToPracticeHome}
                className="py-2 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer text-zinc-400 hover:text-cyan-300 hover:bg-[#181a24]"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Practice Home</span>
              </button>

              <button
                id="tab-btn-play-engine"
                type="button"
                onClick={() => handleTabChange('play_engine')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'play_engine'
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-600 text-zinc-950 shadow-md font-black'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#181a24]'
                }`}
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Play Engine</span>
              </button>

              <button
                id="tab-btn-opening-explorer"
                type="button"
                onClick={() => handleTabChange('explorer')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'explorer'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#181a24]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explorer</span>
              </button>

              <button
                id="tab-btn-puzzles"
                type="button"
                onClick={() => handleTabChange('puzzles')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'puzzles'
                    ? 'bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-md font-black'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#181a24]'
                }`}
              >
                <Puzzle className="w-3.5 h-3.5" />
                <span>Puzzles</span>
              </button>

              <button
                id="tab-btn-board-editor"
                type="button"
                onClick={() => handleTabChange('editor')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'editor'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#181a24]'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Editor</span>
              </button>

              <button
                id="tab-btn-solo-chess"
                type="button"
                onClick={() => handleTabChange('solo')}
                className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'solo'
                    ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-md font-black'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#181a24]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Solo Chess</span>
              </button>
              </div>
            )}

            {/* OPTION 1: UNIFIED BOARD EDITOR | ANALYSIS | IMPORT PGN */}
            {activeTab === 'editor' && (
              <div id="content-board-editor" className="space-y-4 animate-fadeIn">
                {/* Seamless Mode Switcher: BOARD EDITOR | ANALYSIS | IMPORT PGN | VIDEO INPUT AND ANALYSE */}
                <div
                  id="analysis-board-mode-switcher"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-zinc-800 bg-[#10121a] p-1.5"
                >
                  <button
                    id="btn-mode-board-editor"
                    type="button"
                    onClick={handleUnlockBoardEditor}
                    className={`rounded-lg px-3 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      editorSubMode === 'editor'
                        ? 'bg-amber-400 text-zinc-950 shadow-md'
                        : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
                    }`}
                  >
                    Board Editor
                  </button>
                  <button
                    id="btn-mode-analysis"
                    type="button"
                    onClick={handleAnalyzeWithStockfish}
                    className={`rounded-lg px-3 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      editorSubMode === 'analysis'
                        ? 'bg-cyan-400 text-zinc-950 shadow-md'
                        : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
                    }`}
                  >
                    Analysis
                  </button>
                  <button
                    id="btn-mode-import-pgn"
                    type="button"
                    onClick={() => {
                      analysisRequestIdRef.current += 1;
                      setEditorSubMode('pgn');
                      setIsAnalysisMode(false);
                      setIsAnalyzing(false);
                      setAnalysisError(null);
                    }}
                    className={`rounded-lg px-3 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      editorSubMode === 'pgn'
                        ? 'bg-emerald-400 text-zinc-950 shadow-md'
                        : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-zinc-100'
                    }`}
                  >
                    Import PGN / Analyze Game
                  </button>
                  <button
                    id="btn-mode-video-input"
                    type="button"
                    onClick={() => {
                      analysisRequestIdRef.current += 1;
                      setEditorSubMode('video');
                      setIsAnalysisMode(false);
                      setIsAnalyzing(false);
                      setAnalysisError(null);
                    }}
                    className={`rounded-lg px-3 py-2 text-xs font-black uppercase tracking-wider transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      editorSubMode === 'video'
                        ? 'bg-gradient-to-r from-fuchsia-500 to-rose-500 text-white shadow-md'
                        : 'text-zinc-400 hover:bg-zinc-800/80 hover:text-fuchsia-200'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5 shrink-0" />
                    <span>Video Input and Analyse</span>
                  </button>
                </div>

                {/* VIDEO INPUT & AUTO-PGN ANALYSIS SUB-MODE */}
                {editorSubMode === 'video' ? (
                  <div
                    id="video-input-analysis-panel"
                    className="rounded-2xl border border-fuchsia-500/30 bg-[#111420] p-5 space-y-4 shadow-xl"
                  >
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
                      onChange={handleVideoFileChange}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/40 flex items-center justify-center text-fuchsia-300">
                          <Video className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-black uppercase tracking-wider text-white">
                            Video Input and Analyse
                          </h3>
                          <p className="text-xs text-zinc-400">
                            Paste a YouTube / chess video link or upload a chess game video — Prof.Chess AI watches the chessboard, converts the played moves into PGN, and automatically runs full Stockfish 19 game analysis.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isAnalyzingVideo}
                        onClick={() => videoInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-rose-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-fuchsia-950/40 hover:from-fuchsia-400 hover:to-rose-400 disabled:opacity-50 transition-all cursor-pointer"
                      >
                        {isAnalyzingVideo ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Video className="w-4 h-4" />
                        )}
                        <span>{isAnalyzingVideo ? 'Processing Video...' : 'Select Chess Video'}</span>
                      </button>
                    </div>

                    {/* Video Link Input (YouTube, Shorts, Instagram, Twitch, Direct MP4, etc.) */}
                    <div className="rounded-xl border border-fuchsia-500/25 bg-black/35 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-fuchsia-200">
                        <Link2 className="w-4 h-4 text-fuchsia-400" />
                        <span>Paste Video Link (YouTube, Shorts, Instagram, Vimeo, or Direct Video URL)</span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="input-video-url"
                          type="url"
                          value={videoLinkInput}
                          onChange={(e) => setVideoLinkInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !isAnalyzingVideo && videoLinkInput.trim()) {
                              void handleAnalyzeVideoLink();
                            }
                          }}
                          placeholder="https://www.youtube.com/watch?v=... or any video link"
                          disabled={isAnalyzingVideo}
                          className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950/90 px-3.5 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-fuchsia-400 focus:outline-none disabled:opacity-50"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            id="btn-open-video-link"
                            type="button"
                            disabled={!videoLinkInput.trim()}
                            onClick={() => {
                              try {
                                const parsed = new URL(videoLinkInput.trim());
                                if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                                  window.open(parsed.toString(), '_blank', 'noopener,noreferrer');
                                }
                              } catch {
                                setVideoError('Please enter a valid http:// or https:// link to open.');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-xs font-bold text-zinc-200 hover:border-fuchsia-400/50 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                            title="Open link in a new tab"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Link</span>
                          </button>
                          <button
                            id="btn-analyze-video-link"
                            type="button"
                            disabled={isAnalyzingVideo || !videoLinkInput.trim()}
                            onClick={() => void handleAnalyzeVideoLink()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-500 to-rose-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-md hover:from-fuchsia-400 hover:to-rose-400 disabled:opacity-45 transition-all cursor-pointer whitespace-nowrap"
                          >
                            {isAnalyzingVideo ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5" />
                            )}
                            <span>Analyse Link</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-widest text-zinc-500">
                      <div className="h-px flex-1 bg-zinc-800" />
                      <span>OR UPLOAD VIDEO FILE</span>
                      <div className="h-px flex-1 bg-zinc-800" />
                    </div>

                    {/* Drop / Upload Target Area */}
                    <button
                      type="button"
                      disabled={isAnalyzingVideo}
                      onClick={() => videoInputRef.current?.click()}
                      className="w-full rounded-xl border-2 border-dashed border-fuchsia-500/35 bg-fuchsia-950/10 hover:bg-fuchsia-950/20 hover:border-fuchsia-400/60 p-6 text-center transition-all cursor-pointer disabled:opacity-60"
                    >
                      <div className="flex flex-col items-center gap-2">
                        <Video className="w-8 h-8 text-fuchsia-300" />
                        <div className="text-sm font-bold text-zinc-100">
                          {videoFileName ? `Selected: ${videoFileName}` : 'Click to upload a chess game video (MP4, WebM, MOV)'}
                        </div>
                        <div className="text-xs text-zinc-400 max-w-lg">
                          Works best with clear top-down screen recordings from Chess.com, Lichess, or over-the-board videos. Moves are verified legally with chess.js before analysis.
                        </div>
                      </div>
                    </button>

                    {/* Progress Indicator */}
                    {isAnalyzingVideo && videoProgress && (
                      <div className="rounded-xl border border-fuchsia-500/30 bg-black/40 p-4 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-fuchsia-200 flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-fuchsia-400" />
                            {videoProgress.message}
                          </span>
                          <span className="font-mono text-fuchsia-300">{videoProgress.percent}%</span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-rose-500 to-amber-400 transition-all duration-300"
                            style={{ width: `${videoProgress.percent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Error Feedback */}
                    {videoError && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-bold text-rose-100">Video Conversion Notice</div>
                          <div>{videoError}</div>
                        </div>
                      </div>
                    )}

                    {/* Previous Converted Result Quick Re-Open */}
                    {videoResult && !isAnalyzingVideo && (
                      <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-bold text-emerald-300">
                            {videoResult.sourceUrl
                              ? `Converted ${videoResult.movesCount} legal moves from ${videoResult.sourceTitle || 'video link'} (${videoResult.confidence} confidence)`
                              : `Converted ${videoResult.movesCount} legal moves from ${videoResult.framesAnalyzed} frames (${videoResult.confidence} confidence)`}
                          </div>
                          <div className="flex items-center gap-2">
                            {videoResult.sourceUrl && (
                              <a
                                href={videoResult.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-900/50 transition-colors"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Open Video</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setVideoImportedPgn(videoResult.pgn);
                                setVideoAutoAnalyzeKey((prev) => prev + 1);
                                setEditorSubMode('pgn');
                              }}
                              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:bg-emerald-400 transition-colors cursor-pointer"
                            >
                              Open Full PGN Analysis
                            </button>
                          </div>
                        </div>
                        <pre className="max-h-28 overflow-y-auto rounded-lg bg-black/50 p-2.5 text-[11px] font-mono text-zinc-300 whitespace-pre-wrap">
                          {videoResult.pgn}
                        </pre>
                      </div>
                    )}
                  </div>
                ) : editorSubMode === 'pgn' ? (
                  <PgnAnalysisPanel
                    boardTheme={boardTheme}
                    initialPgn={videoImportedPgn}
                    autoAnalyzeKey={videoAutoAnalyzeKey}
                    onGoBackHome={() => {
                      handleReturnToPracticeHome();
                      onClose();
                    }}
                    onSyncBoard={handleSyncBoardFromPgn}
                  />
                ) : (
                <>
                {/* Castling Rights & En Passant Controls in Board Editor Mode */}
                {!isAnalysisMode && (() => {
                  const fenParts = boardFen.trim().split(/\s+/);
                  const castlingStr = fenParts[2] || '-';
                  const epStr = fenParts[3] || '-';
                  const epOptions = ['-', 'a3', 'b3', 'c3', 'd3', 'e3', 'f3', 'g3', 'h3', 'a6', 'b6', 'c6', 'd6', 'e6', 'f6', 'g6', 'h6'];
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#12151f] px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-zinc-400">Castling:</span>
                        {(['K', 'Q', 'k', 'q'] as const).map((flag) => {
                          const active = castlingStr.includes(flag);
                          const label =
                            flag === 'K' ? 'W O-O' : flag === 'Q' ? 'W O-O-O' : flag === 'k' ? 'B O-O' : 'B O-O-O';
                          return (
                            <button
                              key={flag}
                              type="button"
                              onClick={() => handleToggleCastlingRight(flag)}
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
                                active
                                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                  : 'border-zinc-700 bg-zinc-900 text-zinc-500 hover:text-zinc-300'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <label className="flex items-center gap-1.5 text-zinc-400 font-bold">
                        <span>En Passant:</span>
                        <select
                          aria-label="En passant target square"
                          value={epStr}
                          onChange={(e) => handleChangeEnPassantSquare(e.target.value)}
                          className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-200 focus:border-amber-400 focus:outline-none cursor-pointer"
                        >
                          {epOptions.map((sq) => (
                            <option key={sq} value={sq}>
                              {sq === '-' ? 'None (-)' : sq}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  );
                })()}

                {/* Piece Palette & Tools OR Active Analysis Play Controls */}
                {isAnalysisMode ? (
                  <div
                    id="analysis-mode-locked-panel"
                    className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#111927] via-[#131d2e] to-[#101724] border-2 border-cyan-500/60 shadow-xl space-y-4 animate-fadeIn"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center justify-center shadow-inner">
                          <Lock className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                              Analysis Mode Active • Board Editing Locked
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Playable Board
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-300 mt-0.5">
                            Board editing options are locked. Make moves on the board or click below to play the engine's recommendation.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          id="btn-unlock-board-editor"
                          type="button"
                          onClick={handleUnlockBoardEditor}
                          className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 hover:border-zinc-500 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
                          title="Unlock board editing to place or remove pieces again"
                        >
                          <Unlock className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Unlock & Edit Board</span>
                        </button>
                      </div>
                    </div>

                    {/* Interactive Move Navigation Bar in Analysis Mode */}
                    <div className="p-3 rounded-xl bg-black/40 border border-zinc-800/90 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Play Suggested Move Button */}
                        {engineAnalysis && (
                          <button
                            id="btn-analysis-bar-play-suggested"
                            type="button"
                            onClick={handlePlaySuggestedMove}
                            disabled={isAnalyzing}
                            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-zinc-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer disabled:opacity-40 transition-all"
                            title={`Execute suggested move ${engineAnalysis.bestMoveSan}`}
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Play Engine Move ({engineAnalysis.bestMoveSan})</span>
                          </button>
                        )}

                        {/* Undo Move Button */}
                        <button
                          id="btn-analysis-undo-move"
                          type="button"
                          onClick={handleAnalysisUndo}
                          disabled={analysisFenHistory.length <= 1 || isAnalyzing}
                          className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-35 disabled:cursor-not-allowed text-zinc-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-zinc-700"
                          title="Take back last played move in analysis"
                        >
                          <Undo2 className="w-3.5 h-3.5 text-zinc-300" />
                          <span>Undo Move</span>
                        </button>

                        {/* Reset Position Button */}
                        {analysisMoveHistory.length > 0 && (
                          <button
                            id="btn-analysis-reset-base"
                            type="button"
                            onClick={handleResetToAnalyzedBase}
                            disabled={isAnalyzing}
                            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-zinc-800"
                            title="Reset back to the analyzed starting position"
                          >
                            <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Reset Position</span>
                          </button>
                        )}
                      </div>

                      {/* Played Line in Analysis */}
                      {analysisMoveHistory.length > 0 && (
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-zinc-400 font-medium">Played in Analysis:</span>
                          <div className="flex items-center gap-1 overflow-x-auto max-w-xs font-mono font-bold text-amber-300">
                            {analysisMoveHistory.map((m, idx) => (
                              <span key={idx} className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[11px]">
                                {idx + 1}. {m}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Standard Piece Palette & Tools (When editing before running analysis) */
                  <div className="p-4 rounded-xl bg-[#161822] border border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-cyan-400" />
                        Board Palette & Actions
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {selectedTool === 'move' ? (
                          <span className="text-emerald-400 font-semibold">● Move Mode Active: Click any piece to play</span>
                        ) : (
                          <span>Brush active: <strong className="text-cyan-300 font-mono">{selectedTool}</strong> (click to place)</span>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Move / Play Mode Tool Button (ACTIVE BY DEFAULT) */}
                      <button
                        id="palette-tool-move"
                        type="button"
                        onClick={() => setSelectedTool('move')}
                        className={`h-9 px-3.5 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                          selectedTool === 'move'
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-md ring-2 ring-emerald-400'
                            : 'bg-[#10121a] border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Move className="w-3.5 h-3.5" />
                        <span>Move / Play</span>
                      </button>

                      {/* White Pieces */}
                      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#10121a] border border-zinc-800">
                        {(['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'] as const).map((pCode) => (
                          <button
                            key={pCode}
                            id={`palette-${pCode}`}
                            type="button"
                            onClick={() => setSelectedTool(selectedTool === pCode ? 'move' : pCode)}
                            title={`Place ${pCode}`}
                            className={`w-9 h-9 rounded-lg flex items-center justify-center p-1 transition-all cursor-pointer ${
                              selectedTool === pCode
                                ? 'bg-cyan-500/30 border border-cyan-400 ring-2 ring-cyan-400/40 shadow-sm'
                                : 'hover:bg-zinc-800/80 border border-transparent'
                            }`}
                          >
                            <ChessPiece type={pCode[1].toLowerCase() as any} color="w" />
                          </button>
                        ))}
                      </div>

                      {/* Black Pieces */}
                      <div className="flex items-center gap-1 p-1 rounded-lg bg-[#10121a] border border-zinc-800">
                        {(['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const).map((pCode) => (
                          <button
                            key={pCode}
                            id={`palette-${pCode}`}
                            type="button"
                            onClick={() => setSelectedTool(selectedTool === pCode ? 'move' : pCode)}
                            title={`Place ${pCode}`}
                            className={`w-9 h-9 rounded-lg flex items-center justify-center p-1 transition-all cursor-pointer ${
                              selectedTool === pCode
                                ? 'bg-cyan-500/30 border border-cyan-400 ring-2 ring-cyan-400/40 shadow-sm'
                                : 'hover:bg-zinc-800/80 border border-transparent'
                            }`}
                          >
                            <ChessPiece type={pCode[1].toLowerCase() as any} color="b" />
                          </button>
                        ))}
                      </div>

                      {/* Erase Tool */}
                      <button
                        id="palette-trash"
                        type="button"
                        onClick={() => setSelectedTool(selectedTool === 'trash' ? 'move' : 'trash')}
                        className={`h-9 px-3 rounded-lg flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                          selectedTool === 'trash'
                            ? 'bg-red-500/20 text-red-300 border border-red-500/40 ring-2 ring-red-500/30'
                            : 'bg-[#10121a] border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Erase</span>
                      </button>

                      {/* Starting Board & Clear All Actions */}
                      <div className="ml-auto flex items-center gap-2">
                        <button
                          id="btn-editor-starting-pos"
                          type="button"
                          onClick={handleResetStartingPosition}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors cursor-pointer"
                        >
                          Starting Board
                        </button>

                        {/* CLEAR ALL BUTTON: Completely clears all pieces to an empty 8x8 board */}
                        <button
                          id="btn-editor-clear-board"
                          type="button"
                          onClick={handleClearBoard}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-950/40 hover:bg-red-900/60 text-red-300 border border-red-800/50 transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-400" />
                          <span>Clear All</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* THE ENGINE ICON BUTTON TO RUN ANALYSIS */}
                <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-r from-[#172236] via-[#141d2f] to-[#121927] border border-cyan-500/40 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-zinc-950 flex items-center justify-center shadow-lg shadow-cyan-500/30">
                      <Cpu className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                        <span>Stockfish Engine Analysis</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                          DEPTH 18
                        </span>
                      </h4>
                      <p className="text-xs text-zinc-300">
                        Calculate exact position evaluation, tactical threats, and recommended continuation
                      </p>
                    </div>
                  </div>

                  <button
                    id="btn-analyze-engine-position"
                    type="button"
                    onClick={handleAnalyzeWithStockfish}
                    disabled={isAnalyzing}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl font-bold text-xs bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 disabled:opacity-50 text-zinc-950 shadow-md shadow-cyan-950/40 transition-all flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <>
                        <div className="w-4 h-4 rounded-full border-2 border-zinc-950 border-t-transparent animate-spin" />
                        <span>Calculating Depth 18...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-4 h-4 fill-current" />
                        <span>Run Engine Analysis</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Error Banner */}
                {analysisError && (
                  <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200">
                    {analysisError}
                  </div>
                )}

                {/* Thorough position analysis results & move-by-move explanations */}
                {engineAnalysis && (
                  <div
                    id="engine-analysis-results"
                    className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-[#161824] to-[#12141d] border border-cyan-500/40 shadow-xl space-y-5 animate-fadeIn"
                  >
                    {/* Top Overview & Best Move Banner */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-800">
                      <div className="flex items-center gap-3">
                        <div className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-cyan-500/50 font-mono font-black text-xl text-cyan-300 shadow-inner">
                          {engineAnalysis.evalScore}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                            {engineAnalysis.status === 'white_winning' && 'White has a decisive winning advantage'}
                            {engineAnalysis.status === 'white_better' && 'White holds a distinct positional edge'}
                            {engineAnalysis.status === 'equal' && 'Position is dynamically balanced'}
                            {engineAnalysis.status === 'black_better' && 'Black holds a distinct positional edge'}
                            {engineAnalysis.status === 'black_winning' && 'Black has a decisive winning advantage'}
                            {engineAnalysis.status === 'checkmate' && 'Forced Checkmate sequence'}
                          </div>
                          <div className="text-[11px] text-cyan-400/90 font-medium">
                            Position evaluation and suggested continuation
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-xs text-zinc-400 font-semibold">Recommended Move:</span>
                        <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/50 font-mono font-bold text-base shadow-sm">
                          {engineAnalysis.bestMoveSan}
                        </div>
                        <button
                          id="btn-play-engine-best-move"
                          type="button"
                          onClick={handlePlaySuggestedMove}
                          disabled={isAnalyzing}
                          className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-zinc-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer disabled:opacity-40 transition-all"
                          title={`Play ${engineAnalysis.bestMoveSan} on the board`}
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play Move</span>
                        </button>
                      </div>
                    </div>

                    {/* Thorough Positional Assessment Section */}
                    {engineAnalysis.thoroughAssessment && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                            <Shield className="w-4 h-4 text-cyan-400" />
                            <span>Thorough Positional Assessment</span>
                          </div>
                          <span className="text-[10px] text-zinc-400">Holistic Strategic Breakdown</span>
                        </div>

                        {/* Overall Summary Box */}
                        <div className="p-3.5 rounded-xl bg-[#1a1f2e] border border-cyan-500/30 text-xs sm:text-sm text-zinc-200 leading-relaxed font-medium">
                          {engineAnalysis.thoroughAssessment.overallSummary}
                        </div>

                        {/* 4 Pillars Grid: Material, King Safety, Center & Space, Piece Activity */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* Material */}
                          <div className="p-3 rounded-xl bg-[#141722] border border-zinc-800 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                              <span className="w-2 h-2 rounded-full bg-blue-400" />
                              <span>Material Balance</span>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {engineAnalysis.thoroughAssessment.materialStatus}
                            </p>
                          </div>

                          {/* King Safety */}
                          <div className="p-3 rounded-xl bg-[#141722] border border-zinc-800 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                              <span className="w-2 h-2 rounded-full bg-red-400" />
                              <span>King Safety</span>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {engineAnalysis.thoroughAssessment.kingSafety}
                            </p>
                          </div>

                          {/* Center & Space */}
                          <div className="p-3 rounded-xl bg-[#141722] border border-zinc-800 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                              <span className="w-2 h-2 rounded-full bg-emerald-400" />
                              <span>Center & Space Control</span>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {engineAnalysis.thoroughAssessment.centerAndSpace}
                            </p>
                          </div>

                          {/* Piece Activity */}
                          <div className="p-3 rounded-xl bg-[#141722] border border-zinc-800 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                              <span className="w-2 h-2 rounded-full bg-amber-400" />
                              <span>Piece Activity & Outposts</span>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {engineAnalysis.thoroughAssessment.pieceActivity}
                            </p>
                          </div>
                        </div>

                        {/* Tactical Motifs & Threats */}
                        {engineAnalysis.thoroughAssessment.keyTactics.length > 0 && (
                          <div className="p-3 rounded-xl bg-[#131620] border border-zinc-800/80 space-y-1.5">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                              <Zap className="w-3.5 h-3.5" />
                              <span>Active Tactical Motifs & Threats</span>
                            </div>
                            <ul className="space-y-1">
                              {engineAnalysis.thoroughAssessment.keyTactics.map((tactic, idx) => (
                                <li key={idx} className="text-xs text-zinc-300 flex items-start gap-2">
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                                  <span>{tactic}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Move-by-Move Explanations Section */}
                    {engineAnalysis.moveExplanations && engineAnalysis.moveExplanations.length > 0 && (
                      <div className="space-y-3 pt-3 border-t border-zinc-800">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                            <BookOpen className="w-4 h-4 text-amber-400" />
                            <span>Move-by-Move Explanations & Continuation</span>
                          </div>
                          <span className="text-[10px] text-zinc-400">
                            Click any move to preview on board
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {engineAnalysis.moveExplanations.map((item, idx) => {
                            const isCurrentlyActive = activeExplanationIndex === idx;
                            return (
                              <div
                                key={idx}
                                className={`p-3 rounded-xl border transition-all ${
                                  isCurrentlyActive
                                    ? 'bg-[#1b2234] border-cyan-400 shadow-md ring-1 ring-cyan-400'
                                    : 'bg-[#141620] border-zinc-800 hover:border-zinc-700'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-md bg-zinc-800 font-mono font-bold text-xs text-cyan-300">
                                      #{idx + 1}
                                    </span>
                                    <span className="font-mono font-bold text-sm text-zinc-100">
                                      {item.moveNumber}. {item.color === 'w' ? '' : '... '}{item.san}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                      {item.tacticalConcept}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handlePlayExplanationMove(item)}
                                      disabled={isAnalyzing}
                                      className="px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 border border-amber-500/40 disabled:opacity-40"
                                      title={`Play ${item.san} directly on the board`}
                                    >
                                      <Play className="w-3 h-3 fill-current" />
                                      <span>Play Move</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isCurrentlyActive) {
                                          setPreviewFen(null);
                                          setActiveExplanationIndex(null);
                                        } else {
                                          setPreviewFen(item.fenAfter);
                                          setActiveExplanationIndex(idx);
                                        }
                                      }}
                                      className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                                        isCurrentlyActive
                                          ? 'bg-cyan-500 text-zinc-950 shadow'
                                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                                      }`}
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>{isCurrentlyActive ? 'Current Preview' : 'Preview Step'}</span>
                                    </button>
                                  </div>
                                </div>

                                <p className="mt-2 text-xs text-zinc-200 leading-relaxed font-normal">
                                  {item.explanation}
                                </p>

                                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-cyan-400/90 font-medium">
                                  <ArrowRight className="w-3 h-3 shrink-0" />
                                  <span>Idea: {item.threatOrIdea}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* FEN Management & AI Screenshot Analysis Input */}
                <div className="p-3 rounded-xl bg-[#111319] border border-zinc-800 space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex items-center gap-1.5 text-zinc-400 font-semibold shrink-0">
                      {isAnalysisMode && <Lock className="w-3 h-3 text-cyan-400" />}
                      <span>FEN:</span>
                    </div>
                    <input
                      id="input-editor-fen"
                      type="text"
                      disabled={isAnalysisMode}
                      value={customFenInput}
                      onChange={(e) => setCustomFenInput(e.target.value)}
                      placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
                      className={`flex-1 w-full bg-black/40 border border-zinc-800 rounded px-2.5 py-1.5 font-mono text-[11px] ${
                        isAnalysisMode ? 'text-zinc-500 cursor-not-allowed' : 'text-zinc-300'
                      }`}
                    />
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        id="btn-apply-fen"
                        type="button"
                        disabled={isAnalysisMode}
                        onClick={handleApplyCustomFen}
                        className={`px-2.5 py-1.5 rounded font-semibold text-[11px] transition-colors ${
                          isAnalysisMode
                            ? 'bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer'
                        }`}
                        title={isAnalysisMode ? 'Board editing locked during analysis. Unlock above to load new FEN.' : 'Apply FEN to board'}
                      >
                        Load FEN
                      </button>
                      <button
                        id="btn-copy-fen"
                        type="button"
                        onClick={handleCopyFen}
                        className="px-2.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        {copiedFen ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedFen ? 'Copied' : 'Copy'}</span>
                      </button>
                      <input
                        ref={screenshotInputRef}
                        id="input-upload-screenshot"
                        type="file"
                        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                        onChange={handleScreenshotFileChange}
                        className="hidden"
                      />
                      <button
                        id="btn-upload-screenshot"
                        type="button"
                        disabled={isAnalysisMode || isAnalyzingScreenshot}
                        onClick={() => screenshotInputRef.current?.click()}
                        className={`px-2.5 py-1.5 rounded font-semibold text-[11px] flex items-center gap-1.5 border transition-colors ${
                          isAnalysisMode || isAnalyzingScreenshot
                            ? 'bg-zinc-900 text-zinc-500 border-zinc-800 cursor-not-allowed'
                            : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-500/40 cursor-pointer'
                        }`}
                        title={
                          isAnalysisMode
                            ? 'Unlock board editing above to upload a new chessboard screenshot.'
                            : 'Upload a PNG or JPG chessboard screenshot for AI position recognition'
                        }
                      >
                        {isAnalyzingScreenshot ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                        ) : (
                          <Camera className="w-3.5 h-3.5 text-cyan-300" />
                        )}
                        <span>
                          {isAnalyzingScreenshot ? 'Reading Board…' : 'Upload Screenshot (AI Analysis)'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Loading indicator during AI Vision screenshot processing */}
                  {isAnalyzingScreenshot && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-cyan-200 text-xs"
                    >
                      <Loader2 className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
                      <span>AI Vision is scanning all 64 squares, piece colors, and board orientation…</span>
                    </div>
                  )}

                  {/* Screenshot recognition error */}
                  {screenshotError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-200 text-xs"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{screenshotError}</span>
                    </div>
                  )}

                  {/* Screenshot recognition success banner */}
                  {screenshotInfo && !isAnalyzingScreenshot && (
                    <div
                      data-testid="screenshot-recognition-banner"
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-emerald-200 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-bold flex flex-wrap items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>Position loaded from screenshot</span>
                          <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                            {screenshotInfo.orientation === 'black' ? 'Black POV' : 'White POV'}
                          </span>
                          <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                            {screenshotInfo.sideToMove === 'w' ? 'White to move' : 'Black to move'}
                          </span>
                          <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] uppercase text-cyan-200">
                            {screenshotInfo.confidence} confidence
                          </span>
                        </div>
                        {screenshotInfo.notes && (
                          <p className="text-[11px] text-zinc-300 leading-relaxed">{screenshotInfo.notes}</p>
                        )}
                      </div>
                      {!isAnalysisMode && (
                        <button
                          type="button"
                          onClick={handleToggleScreenshotTurn}
                          className="shrink-0 self-start sm:self-center px-2.5 py-1 rounded-md border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-[11px] font-bold cursor-pointer transition-colors"
                        >
                          Switch to {screenshotInfo.sideToMove === 'w' ? 'Black' : 'White'} to move
                        </button>
                      )}
                    </div>
                  )}
                </div>
                </>
                )}
              </div>
            )}

            {/* OPTION 2: OPENING EXPLORER (CHESS.COM & LICHESS) */}
            {activeTab === 'explorer' && (
              <div id="content-opening-explorer" className="space-y-4 animate-fadeIn">
                {/* Platform Selector Buttons */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-[#161822] border border-zinc-800">
                  <div>
                    <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
                      <Globe className="w-4 h-4 text-emerald-400" />
                      Opening Explorer Database
                    </span>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Make moves on the board or select lines to view games played and win percentages
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Chess.com Option */}
                    <button
                      id="explorer-btn-chesscom"
                      type="button"
                      onClick={() => setExplorerPlatform('chess.com')}
                      className={`px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                        explorerPlatform === 'chess.com'
                          ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950/40 ring-2 ring-emerald-400'
                          : 'bg-[#10121a] border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <div className="w-3.5 h-3.5 rounded-full bg-emerald-400 flex items-center justify-center text-[8px] text-black font-black">
                        C
                      </div>
                      <span>Chess.com</span>
                    </button>

                    {/* Lichess Option */}
                    <button
                      id="explorer-btn-lichess"
                      type="button"
                      onClick={() => setExplorerPlatform('lichess')}
                      className={`px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                        explorerPlatform === 'lichess'
                          ? 'bg-sky-600 text-white shadow-md shadow-sky-950/40 ring-2 ring-sky-400'
                          : 'bg-[#10121a] border border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <div className="w-3.5 h-3.5 rounded-full bg-sky-400 flex items-center justify-center text-[8px] text-black font-black">
                        ♞
                      </div>
                      <span>Lichess</span>
                    </button>
                  </div>
                </div>

                {/* IDENTIFIED OPENING & VARIATION HERO DISPLAY */}
                <div
                  id="explorer-opening-variation-banner"
                  className="p-4 rounded-xl bg-gradient-to-r from-[#10241f] via-[#122228] to-[#111c25] border border-emerald-500/40 shadow-lg shadow-emerald-950/20 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-mono font-black uppercase tracking-wider bg-emerald-500/25 text-emerald-300 border border-emerald-500/40">
                        {identifiedOpening.eco}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-zinc-800/80 text-zinc-300 border border-zinc-700">
                        {identifiedOpening.isBook ? 'Recognized Opening' : 'Position Continuation'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-zinc-400">
                        <strong className="text-zinc-200">{openingStats?.totalGames.toLocaleString()}</strong> games in{' '}
                        <span className="font-semibold text-emerald-400">
                          {explorerPlatform === 'chess.com' ? 'Chess.com' : 'Lichess'}
                        </span>
                      </span>
                      <button
                        id="btn-explorer-back"
                        type="button"
                        onClick={handleExplorerStepBack}
                        disabled={explorerFenHistory.length <= 1}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>
                      <button
                        id="btn-explorer-reset"
                        type="button"
                        onClick={handleExplorerReset}
                        className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>

                  {/* Stated Opening & Variation Highlight Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div className="p-3 rounded-lg bg-black/40 border border-emerald-500/30">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Opening</span>
                      </div>
                      <div className="text-base sm:text-lg font-black text-white mt-0.5 tracking-tight">
                        {identifiedOpening.openingName}
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-black/40 border border-amber-500/30">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Variation</span>
                      </div>
                      <div className="text-base sm:text-lg font-black text-amber-300 mt-0.5 tracking-tight">
                        {identifiedOpening.variationName}
                      </div>
                    </div>
                  </div>

                  {/* MOST POPULAR MOVE IN THIS POSITION SPOTLIGHT CARD */}
                  {mostPopularMove && (
                    <div
                      id="explorer-most-popular-card"
                      className="p-3.5 rounded-xl bg-gradient-to-r from-[#17251d] via-[#1b2c21] to-[#14232c] border border-amber-500/50 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-3.5"
                    >
                      <div className="flex items-start sm:items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0 mt-0.5 sm:mt-0 shadow-inner">
                          <Flame className="w-6 h-6 animate-pulse" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-500/40 flex items-center gap-1 shadow-sm">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>Most Popular Move</span>
                            </span>
                            <span className="text-xs font-mono font-bold text-emerald-300">
                              {mostPopularMove.popularityPct}% player choice
                            </span>
                            <span className="text-zinc-500 text-xs">•</span>
                            <span className="text-xs text-zinc-300">
                              <strong className="text-white">{mostPopularMove.gamesCount.toLocaleString()}</strong> games
                            </span>
                          </div>

                          <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                            <span className="text-2xl font-mono font-black text-amber-300 tracking-tight">
                              {mostPopularMove.san}
                            </span>
                            <span className="text-sm font-bold text-zinc-100">
                              {mostPopularMove.nextVariationName || mostPopularMove.name}
                            </span>
                            <span className="text-xs font-mono font-bold text-amber-400/90">
                              ({mostPopularMove.nextEco || mostPopularMove.eco})
                            </span>
                          </div>

                          <div className="text-[11px] text-zinc-400 mt-1 flex items-center gap-2 flex-wrap font-medium">
                            <span>Outcomes:</span>
                            <span className="font-semibold text-zinc-200">{mostPopularMove.whiteWinPct}% White Wins</span>
                            <span className="text-zinc-600">/</span>
                            <span className="font-semibold text-zinc-400">{mostPopularMove.drawPct}% Draws</span>
                            <span className="text-zinc-600">/</span>
                            <span className="font-semibold text-zinc-200">{mostPopularMove.blackWinPct}% Black Wins</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
                        <button
                          id="btn-play-popular-move"
                          type="button"
                          onClick={() => handleExplorerMoveSelect(mostPopularMove.san)}
                          className="flex-1 md:flex-none px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5 transition-all shadow-md shadow-amber-950/40 cursor-pointer hover:scale-[1.02] active:scale-95"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play Popular Move ({mostPopularMove.san})</span>
                        </button>
                        <button
                          id="btn-toggle-popular-arrow"
                          type="button"
                          onClick={() => setShowPopularMoveOnBoard((prev) => !prev)}
                          title={showPopularMoveOnBoard ? 'Hide Popular Move Arrow on Board' : 'Show Popular Move Arrow on Board'}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                            showPopularMoveOnBoard
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                              : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {showPopularMoveOnBoard ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                          <span className="hidden sm:inline">{showPopularMoveOnBoard ? 'Board Arrow' : 'Arrow Off'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Move Breadcrumbs / Played Line */}
                  {explorerMoveHistory.length > 0 ? (
                    <div className="p-2.5 rounded-lg bg-[#0e141a] border border-zinc-800 flex items-center gap-2 overflow-x-auto text-xs font-mono">
                      <span className="text-zinc-500 text-[11px] font-bold shrink-0">Moves Played:</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {explorerMoveHistory.map((m, i) => (
                          <span
                            key={i}
                            className={`px-1.5 py-0.5 rounded text-xs ${
                              i === explorerMoveHistory.length - 1
                                ? 'bg-emerald-500/30 text-emerald-200 font-bold border border-emerald-500/40'
                                : 'bg-zinc-800 text-zinc-300'
                            }`}
                          >
                            {i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}
                            {m}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-zinc-400 italic">
                      Click any candidate move below or play moves directly on the board to explore openings.
                    </div>
                  )}
                </div>

                {/* Statistics Table */}
                <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#141620]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#181a26] text-zinc-400 uppercase text-[10px] font-bold border-b border-zinc-800">
                      <tr>
                        <th className="py-2.5 px-3">Next Move</th>
                        <th className="py-2.5 px-3">Resulting Opening / Variation</th>
                        <th className="py-2.5 px-3">Popularity (% Share)</th>
                        <th className="py-2.5 px-3 text-right">People / Games Played</th>
                        <th className="py-2.5 px-3 min-w-[200px]">Win % (White / Draw / Black)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60 font-medium">
                      {candidateMovesWithDetails && candidateMovesWithDetails.length > 0 ? (
                        candidateMovesWithDetails.map((move) => (
                          <tr
                            key={move.san}
                            onClick={() => handleExplorerMoveSelect(move.san)}
                            className={`hover:bg-zinc-800/50 cursor-pointer transition-colors group ${
                              move.isMostPopular ? 'bg-amber-500/[0.04]' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 font-mono font-bold text-amber-300 group-hover:text-amber-200">
                              <div className="flex items-center gap-1.5">
                                <span className="px-2 py-1 rounded bg-amber-500/10 border border-amber-500/20 group-hover:bg-amber-500/25 transition-colors">
                                  {move.san}
                                </span>
                                {move.isMostPopular ? (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/25 text-amber-300 border border-amber-500/40 shadow-sm">
                                    <Flame className="w-2.5 h-2.5 text-amber-400" />
                                    <span>Most Popular</span>
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-zinc-500 bg-zinc-800/80">
                                    #{move.rank}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-zinc-200">
                              <div className="font-semibold text-zinc-100 flex items-center gap-1.5">
                                <span>{move.nextVariationName || move.name}</span>
                              </div>
                              <div className="text-[11px] text-zinc-400 flex items-center gap-1 mt-0.5">
                                <span className="text-emerald-300/90">{move.nextOpeningName}</span>
                                <span className="text-zinc-600">•</span>
                                <span className="font-mono text-amber-400/90 text-[10px]">{move.nextEco || move.eco}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px] font-mono">
                                  <span className={move.isMostPopular ? 'font-black text-amber-300' : 'text-zinc-300'}>
                                    {move.popularityPct}%
                                  </span>
                                  {move.isMostPopular && (
                                    <span className="text-[9px] text-amber-400 font-bold uppercase tracking-wider">Top Move</span>
                                  )}
                                </div>
                                <div className="h-1.5 w-24 bg-zinc-800 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      move.isMostPopular ? 'bg-amber-400' : 'bg-emerald-500/70'
                                    }`}
                                    style={{ width: `${Math.min(100, Math.max(8, move.relativePopularity))}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-zinc-300">
                              {move.gamesCount.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3">
                              {/* Visual tripartite win rate bar */}
                              <div className="space-y-1">
                                <div className="h-4 rounded-md overflow-hidden flex text-[10px] font-bold text-center font-mono">
                                  <div
                                    style={{ width: `${move.whiteWinPct}%` }}
                                    className="bg-zinc-200 text-zinc-950 flex items-center justify-center"
                                    title={`White Win: ${move.whiteWinPct}% (${move.whiteWins.toLocaleString()} games)`}
                                  >
                                    {move.whiteWinPct >= 18 && `${move.whiteWinPct}%`}
                                  </div>
                                  <div
                                    style={{ width: `${move.drawPct}%` }}
                                    className="bg-zinc-600 text-zinc-200 flex items-center justify-center border-x border-zinc-700"
                                    title={`Draw: ${move.drawPct}% (${move.draws.toLocaleString()} games)`}
                                  >
                                    {move.drawPct >= 18 && `${move.drawPct}%`}
                                  </div>
                                  <div
                                    style={{ width: `${move.blackWinPct}%` }}
                                    className="bg-zinc-950 text-zinc-300 flex items-center justify-center"
                                    title={`Black Win: ${move.blackWinPct}% (${move.blackWins.toLocaleString()} games)`}
                                  >
                                    {move.blackWinPct >= 18 && `${move.blackWinPct}%`}
                                  </div>
                                </div>
                                <div className="flex justify-between text-[10px] text-zinc-400 font-mono">
                                  <span>White: {move.whiteWinPct}%</span>
                                  <span>Draw: {move.drawPct}%</span>
                                  <span>Black: {move.blackWinPct}%</span>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-zinc-500">
                            No further book moves for this position. Click "Reset" or "Back".
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* OPTION 3: PLAY ENGINE (STOCKFISH ENGINE) - SEQUENTIAL STEP-BY-STEP WIZARD */}
            {activeTab === 'play_engine' && (
              <div id="content-play-engine" className={`space-y-4 ${isEngineBoardFullscreen ? 'flex w-full justify-center' : 'animate-fadeIn'}`}>
                {/* Step 1: Initial Practice State (Entry Point Prompt Only) */}
                <div
                  id="engine-wizard-entry"
                  className={`${isEngineWizardActive && engineSetupStep === 'entry' ? 'flex' : 'hidden'} mx-auto w-full max-w-xl flex-col items-center gap-5 rounded-2xl border border-cyan-500/30 bg-gradient-to-b from-[#181c2b] via-[#141724] to-[#10121a] p-8 text-center shadow-2xl animate-fadeIn sm:p-10 my-4`}
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-300 shadow-lg shadow-cyan-500/15">
                    <Swords className="h-8 w-8 text-cyan-400" />
                  </div>
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Stockfish 19 Engine</span>
                    </div>
                    <h3 className="text-2xl font-black text-zinc-100 sm:text-3xl">
                      Play Against Stockfish
                    </h3>
                    <p className="mt-1 text-sm text-zinc-400 max-w-md mx-auto leading-relaxed">
                      Pick your time control, select your engine difficulty, and test your skills on a clean, dedicated match board.
                    </p>
                  </div>
                  <button
                    id="btn-play-against-engine"
                    type="button"
                    onClick={() => setEngineSetupStep('time')}
                    className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 px-8 py-3.5 text-base font-extrabold text-zinc-950 shadow-lg shadow-amber-500/25 transition-all hover:scale-[1.02] cursor-pointer sm:w-auto"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Play Against Engine</span>
                  </button>

                  {/* Accessible switcher for other practice tools and back to practice home */}
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-3 text-xs text-zinc-400 border-t border-zinc-800/80 w-full mt-2">
                    <button
                      id="btn-engine-back-to-practice-home"
                      type="button"
                      onClick={handleReturnToPracticeHome}
                      className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 transition-colors font-bold cursor-pointer"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>Practice Home</span>
                    </button>
                    <span className="text-zinc-700">•</span>
                    <span className="text-zinc-500">Other Modes:</span>
                    <button
                      id="tab-btn-opening-explorer"
                      type="button"
                      onClick={() => handleTabChange('explorer')}
                      className="text-zinc-400 hover:text-emerald-300 transition-colors font-medium underline underline-offset-4 cursor-pointer"
                    >
                      Opening Explorer
                    </button>
                    <span className="text-zinc-700">•</span>
                    <button
                      id="tab-btn-puzzles"
                      type="button"
                      onClick={() => handleTabChange('puzzles')}
                      className="text-zinc-400 hover:text-purple-300 transition-colors font-medium underline underline-offset-4 cursor-pointer"
                    >
                      Puzzles
                    </button>
                    <span className="text-zinc-700">•</span>
                    <button
                      id="tab-btn-board-editor"
                      type="button"
                      onClick={() => handleTabChange('editor')}
                      className="text-zinc-400 hover:text-cyan-300 transition-colors font-medium underline underline-offset-4 cursor-pointer"
                    >
                      Board Editor
                    </button>
                  </div>
                </div>

                {/* Step 2: Time Control Selection */}
                <div className={`${isEngineWizardActive && engineSetupStep === 'time' ? 'block' : 'hidden'} animate-fadeIn space-y-4`}>
                  <ol aria-label="Game setup progress" className="mx-auto flex w-full max-w-3xl items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
                    <li aria-current="step" className="flex-1 rounded-lg border border-emerald-400/70 bg-emerald-500/15 text-emerald-200 px-3 py-2 text-center flex items-center justify-center gap-2">
                      <Clock3 className="w-3.5 h-3.5" />
                      <span>1. Time Control</span>
                    </li>
                    <li className="flex-1 rounded-lg border border-zinc-800 bg-[#111319] text-zinc-500 px-3 py-2 text-center flex items-center justify-center gap-2">
                      <Gauge className="w-3.5 h-3.5" />
                      <span>2. Engine Strength</span>
                    </li>
                  </ol>

                  <TimeControlPicker
                    inline
                    isOpen={isEngineWizardActive && engineSetupStep === 'time'}
                    selectedTimeControlId={selectedEngineTimeControlId}
                    onSelect={(timeControl) => {
                      setSelectedEngineTimeControlId(timeControl.id);
                      setEngineTimeControl(timeControl);
                      setEngineSetupStep('level');
                    }}
                    onContinue={(timeControl) => {
                      setSelectedEngineTimeControlId(timeControl.id);
                      setEngineTimeControl(timeControl);
                      setEngineSetupStep('level');
                    }}
                    onBack={() => setEngineSetupStep('entry')}
                    onClose={() => setEngineSetupStep('entry')}
                    continueLabel="Next: Engine Strength"
                  />
                </div>

                {/* Step 3: Engine Strength Selection & Match Config */}
                <div className={`${isEngineWizardActive && engineSetupStep === 'level' ? 'block' : 'hidden'} mx-auto w-full max-w-3xl space-y-4 animate-fadeIn`}>
                  <ol aria-label="Game setup progress" className="mx-auto flex w-full max-w-3xl items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
                    <li className="flex-1 rounded-lg border border-zinc-700 bg-zinc-800/40 text-zinc-300 px-3 py-2 text-center flex items-center justify-center gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>1. {getTimeControl(selectedEngineTimeControlId).label}</span>
                    </li>
                    <li aria-current="step" className="flex-1 rounded-lg border border-cyan-400/70 bg-cyan-500/15 text-cyan-200 px-3 py-2 text-center flex items-center justify-center gap-2">
                      <Gauge className="w-3.5 h-3.5" />
                      <span>2. Engine Strength</span>
                    </li>
                  </ol>

                  <div
                    id="engine-level-selector-box"
                    className="p-4 rounded-xl bg-gradient-to-r from-[#141a29] via-[#161f30] to-[#121927] border border-cyan-500/40 shadow-lg space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400">
                          <Gauge className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-2">
                            <span>Engine Difficulty Level</span>
                            <span className="px-2 py-0.5 rounded text-[10px] font-black bg-cyan-500/25 text-cyan-300 border border-cyan-500/40">
                              Level {engineLevel} / 18
                            </span>
                          </div>
                          <div className="text-[11px] text-cyan-300 font-medium">
                            {getEloForLevel(engineLevel).title} • {getEloForLevel(engineLevel).elo} Elo
                          </div>
                        </div>
                      </div>

                      {/* Direct Level Number Input with Stepper Controls */}
                      <div className="flex items-center gap-1.5 bg-black/60 border border-zinc-700/80 rounded-xl p-1">
                        <button
                          id="btn-engine-level-minus"
                          type="button"
                          onClick={() => setEngineLevel((prev) => Math.max(1, prev - 1))}
                          disabled={engineLevel <= 1}
                          className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
                          title="Decrease Level"
                        >
                          -
                        </button>

                        <div className="flex items-center px-1">
                          <span className="text-[11px] text-zinc-400 font-bold mr-1">Level:</span>
                          <input
                            id="input-engine-level-direct"
                            type="number"
                            min={1}
                            max={18}
                            value={engineLevel}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              if (!isNaN(val)) {
                                setEngineLevel(Math.min(18, Math.max(1, val)));
                              }
                            }}
                            className="w-12 py-0.5 rounded bg-zinc-900 border border-zinc-600 text-cyan-300 font-mono font-black text-center text-sm focus:outline-none focus:border-cyan-400"
                          />
                        </div>

                        <button
                          id="btn-engine-level-plus"
                          type="button"
                          onClick={() => setEngineLevel((prev) => Math.min(18, prev + 1))}
                          disabled={engineLevel >= 18}
                          className="w-7 h-7 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-30 text-white font-bold text-sm flex items-center justify-center cursor-pointer transition-colors"
                          title="Increase Level"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Smooth Range Slider from 1 to 18 */}
                    <div className="space-y-1">
                      <input
                        id="slider-engine-level"
                        type="range"
                        min={1}
                        max={18}
                        step={1}
                        value={engineLevel}
                        onChange={(e) => setEngineLevel(Number(e.target.value))}
                        className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                      />
                      <div className="flex justify-between text-[10px] text-zinc-500 font-mono px-0.5">
                        <span>1 (Novice)</span>
                        <span>5 (Club)</span>
                        <span>10 (Expert)</span>
                        <span>14 (Master)</span>
                        <span>18 (Max 2950 Elo)</span>
                      </div>
                    </div>

                    <p className="text-[11px] text-zinc-400 italic">
                      {getEloForLevel(engineLevel).desc}
                    </p>
                  </div>

                  {/* Colour chooser, summary of the chosen clock, Back and New Game */}
                  <div
                    className="flex flex-col gap-3 rounded-xl border border-zinc-800 bg-[#161822] p-3.5 shadow-md"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-color)',
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-zinc-300" style={{ color: 'var(--text-color-muted)' }}>Play as:</span>
                        <button
                          id="btn-play-as-white"
                          type="button"
                          aria-pressed={playerColor === 'w'}
                          onClick={() => setPlayerColor('w')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            playerColor === 'w'
                              ? 'bg-zinc-100 text-zinc-950 border-zinc-300 font-black'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                          }`}
                        >
                          White
                        </button>
                        <button
                          id="btn-play-as-black"
                          type="button"
                          aria-pressed={playerColor === 'b'}
                          onClick={() => setPlayerColor('b')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            playerColor === 'b'
                              ? 'bg-amber-400 text-zinc-950 border-amber-300 font-black'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                          }`}
                        >
                          Black
                        </button>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-zinc-400" style={{ color: 'var(--text-color-muted)' }}>
                        <Clock3 className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Time control: <strong className="font-mono text-zinc-100" style={{ color: 'var(--text-color)' }}>{getTimeControl(selectedEngineTimeControlId).label}</strong></span>
                        <button
                          type="button"
                          onClick={() => setEngineSetupStep('time')}
                          className="font-semibold text-cyan-300 underline-offset-2 hover:underline cursor-pointer"
                        >
                          Change
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col-reverse gap-2 border-t border-zinc-800 pt-3 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: 'var(--border-color)' }}>
                      <button
                        id="btn-engine-setup-back"
                        type="button"
                        onClick={() => setEngineSetupStep('time')}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-color)',
                        }}
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Back
                      </button>
                      <button
                        id="btn-play-new-game"
                        type="button"
                        onClick={() => startNewEngineGame(playerColor, getTimeControl(selectedEngineTimeControlId))}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-extrabold text-zinc-950 transition-colors hover:bg-amber-400 cursor-pointer shadow-md shadow-amber-500/20"
                      >
                        <Zap className="h-4 w-4 fill-current" />
                        New Game
                      </button>
                    </div>
                  </div>
                </div>

                {/* Step 4: Dedicated Engine Match Board & Action Controls */}
                {isEngineBoardFullscreen && (
                  <div
                    id="dedicated-engine-board-container"
                    className="mx-auto flex w-full max-w-xl flex-col items-center gap-2.5 px-2 py-1"
                  >
                    {/* Opponent Bar */}
                    <div
                      className="engine-player-bar engine-player-bar--opponent flex h-14 shrink-0 w-full max-w-[min(100%,calc(100dvh-17rem),460px)] items-center justify-between rounded-xl border border-zinc-800 bg-[#141620] px-3.5 py-2 shadow-md"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-color)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          activeClockColorRef.current !== playerColor && !gameResult
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                            : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                        }`}>
                          <Cpu className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 h-5">
                            <span className="text-xs font-bold text-zinc-100 truncate" style={{ color: 'var(--text-color)' }}>Stockfish</span>
                            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-cyan-300 border border-cyan-500/30 shrink-0">
                              Lvl {engineLevel}
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono h-4 flex items-center gap-1.5" style={{ color: 'var(--text-color-muted)' }}>
                            <span>{getEloForLevel(engineLevel).elo} Elo</span>
                            {isEngineThinking ? (
                              <span className="text-cyan-400 font-sans font-medium flex items-center gap-1 shrink-0">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                                Thinking...
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Opponent Clock */}
                      {engineClock && (
                        <div
                          id="engine-opponent-clock"
                          className={`engine-match-clock engine-match-clock--opponent shrink-0 ${
                            activeClockColorRef.current !== playerColor && !gameResult
                              ? 'engine-match-clock--active border-cyan-400/80 bg-cyan-500/20 text-cyan-200 shadow-md shadow-cyan-500/20'
                              : 'engine-match-clock--inactive border-zinc-800 bg-black/40 text-zinc-400'
                          } flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-base font-black tabular-nums transition-colors duration-150`}
                          style={
                            activeClockColorRef.current !== playerColor && !gameResult
                              ? undefined
                              : {
                                  backgroundColor: 'var(--clock-bg-inactive)',
                                  borderColor: 'var(--clock-border-inactive)',
                                  color: 'var(--clock-text-inactive)',
                                }
                          }
                        >
                          <Clock3 className={`h-3.5 w-3.5 shrink-0 ${activeClockColorRef.current !== playerColor && !gameResult ? 'text-cyan-300' : 'text-zinc-500'}`} />
                          <span id="engine-opponent-clock-time">{formatClock(engineClock[playerColor === 'w' ? 'b' : 'w'])}</span>
                        </div>
                      )}
                    </div>

                    {/* Dedicated Chessboard */}
                    <div
                      ref={engineBoardRef}
                      className="relative aspect-square w-full select-none touch-none overflow-hidden rounded-2xl border-4 border-zinc-800/90 shadow-2xl max-w-[min(100%,calc(100dvh-17rem),460px)] shrink-0"
                      style={{
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                        {(isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]).map((r) =>
                          (isFlipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]).map((c) => {
                            const piece = boardMatrix[r][c];
                            const file = String.fromCharCode(97 + c);
                            const rank = 8 - r;
                            const square = `${file}${rank}` as Square;
                            const isLight = (r + c) % 2 === 0;
                            const squareColorClass = isLight ? currentTheme.lightSquare : currentTheme.darkSquare;
                            const isSelected = selectedSquare === square;
                            const isLegalDest = legalDestinations.includes(square);
                            const isBeingDragged = engineDrag.dragState?.from === square;
                            const isDragHover =
                              engineDrag.dragState &&
                              !engineDrag.dragState.isReturning &&
                              engineDrag.dragState.hoverSquare === square;
                            const isEngineMoveFrom = lastEngineMove?.from === square;
                            const isEngineMoveTo = lastEngineMove?.to === square;
                            const isCheckedKing = checkedKingSquare === square;
                            const isPieceHiddenForAnimation =
                              animatingEnginePiece &&
                              (animatingEnginePiece.from === square || animatingEnginePiece.secondaryPiece?.from === square);

                            return (
                              <div
                                key={square}
                                onPointerDown={(e) => {
                                  if (piece && !isPieceHiddenForAnimation) {
                                    engineDrag.handlePiecePointerDown(e, square, piece);
                                  }
                                }}
                                onClick={() => {
                                  if (engineDrag.shouldSuppressClick()) return;
                                  handleSquareClickPlayEngine(square);
                                }}
                                className={`relative flex items-center justify-center cursor-pointer transition-colors ${squareColorClass} ${
                                  isSelected ? 'ring-4 ring-amber-400 ring-inset z-10' : ''
                                } ${
                                  isDragHover ? 'ring-3 ring-amber-300/90 ring-inset z-10' : ''
                                } ${
                                  isEngineMoveFrom ? 'engine-move-origin' : ''
                                } ${
                                  isEngineMoveTo ? 'engine-move-target' : ''
                                } ${
                                  isCheckedKing ? 'engine-checked-king' : ''
                                }`}
                              >
                                {piece && !isPieceHiddenForAnimation && (
                                  <div
                                    className={`w-full h-full p-0.5 pointer-events-none transition-opacity ${
                                      isBeingDragged ? 'opacity-20 scale-90' : ''
                                    }`}
                                  >
                                    <ChessPiece type={piece.type} color={piece.color} />
                                  </div>
                                )}

                                {isCheckedKing && (
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 z-20 bg-red-500/55 ring-4 ring-inset ring-red-200/90"
                                  />
                                )}

                                {isLegalDest && (
                                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                                    {piece ? (
                                      <div className="w-full h-full border-4 border-amber-400/90 rounded-full" />
                                    ) : (
                                      <div className="w-3.5 h-3.5 rounded-full bg-amber-400/90 shadow-md ring-2 ring-black/40" />
                                    )}
                                  </div>
                                )}

                                {/* Coordinate labels */}
                                {c === (isFlipped ? 7 : 0) && (
                                  <span
                                    className={`absolute top-0.5 left-1 text-[9px] font-bold font-mono select-none pointer-events-none ${
                                      isLight
                                        ? currentTheme.coordinateLight || 'text-zinc-700'
                                        : currentTheme.coordinateDark || 'text-zinc-200'
                                    }`}
                                  >
                                    {rank}
                                  </span>
                                )}
                                {r === (isFlipped ? 0 : 7) && (
                                  <span
                                    className={`absolute bottom-0.5 right-1 text-[9px] font-bold font-mono select-none pointer-events-none ${
                                      isLight
                                        ? currentTheme.coordinateLight || 'text-zinc-700'
                                        : currentTheme.coordinateDark || 'text-zinc-200'
                                    }`}
                                  >
                                    {file}
                                  </span>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Moving Engine Piece Animation Layer */}
                      {renderAnimatingPiece()}

                      {/* Chess.com-style Floating Dragged Piece Layer */}
                      {engineDrag.dragState && (
                        <div
                          ref={engineDrag.floatingRef}
                          data-testid="engine-floating-drag-piece"
                          aria-hidden="true"
                          style={{
                            width: `${engineDrag.dragState.squareSize}px`,
                            height: `${engineDrag.dragState.squareSize}px`,
                            willChange: 'transform',
                          }}
                          className="pointer-events-none absolute left-0 top-0 z-50 flex items-center justify-center p-0.5 drop-shadow-[0_14px_20px_rgba(0,0,0,0.55)]"
                        >
                          <ChessPiece
                            type={engineDrag.dragState.piece.type}
                            color={engineDrag.dragState.piece.color}
                          />
                        </div>
                      )}

                      {/* Pawn Promotion Picker */}
                      {renderPromotionPicker()}
                    </div>

                    {/* Player Bar */}
                    <div
                      className="engine-player-bar engine-player-bar--user flex h-14 shrink-0 w-full max-w-[min(100%,calc(100dvh-17rem),460px)] items-center justify-between rounded-xl border border-zinc-800 bg-[#141620] px-3.5 py-2 shadow-md"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-color)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          activeClockColorRef.current === playerColor && !gameResult
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : 'border-zinc-700 bg-zinc-800 text-zinc-300'
                        }`}>
                          <User className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 h-5">
                            <span className="text-xs font-bold text-zinc-100 truncate" style={{ color: 'var(--text-color)' }}>You</span>
                            <span
                              className="rounded bg-zinc-800 px-1.5 py-0.2 text-[10px] font-bold text-zinc-300 border border-zinc-700 shrink-0"
                              style={{
                                backgroundColor: 'var(--bg-card-subtle)',
                                borderColor: 'var(--border-color)',
                                color: 'var(--text-color)',
                              }}
                            >
                              {playerColor === 'w' ? 'White' : 'Black'}
                            </span>
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono h-4 flex items-center truncate" style={{ color: 'var(--text-color-muted)' }}>
                            {gameResult ? 'Game finished' : currentTurn === playerColor ? 'Your turn to move' : 'Waiting for opponent'}
                          </div>
                        </div>
                      </div>

                      {/* Player Clock */}
                      {engineClock && (
                        <div
                          id="engine-player-clock"
                          className={`engine-match-clock engine-match-clock--player shrink-0 ${
                            activeClockColorRef.current === playerColor && !gameResult
                              ? 'engine-match-clock--active border-emerald-400/80 bg-emerald-500/20 text-emerald-200 shadow-md shadow-emerald-500/20'
                              : 'engine-match-clock--inactive border-zinc-800 bg-black/40 text-zinc-400'
                          } flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-base font-black tabular-nums transition-colors duration-150`}
                          style={
                            activeClockColorRef.current === playerColor && !gameResult
                              ? undefined
                              : {
                                  backgroundColor: 'var(--clock-bg-inactive)',
                                  borderColor: 'var(--clock-border-inactive)',
                                  color: 'var(--clock-text-inactive)',
                                }
                          }
                        >
                          <Clock3 className={`h-3.5 w-3.5 shrink-0 ${activeClockColorRef.current === playerColor && !gameResult ? 'text-emerald-300' : 'text-zinc-500'}`} />
                          <span id="engine-player-clock-time">{formatClock(engineClock[playerColor])}</span>
                        </div>
                      )}
                    </div>

                    {/* Dedicated Action Controls: Resign, Draw, Takeback */}
                    {!gameResult && (
                      <div id="engine-game-controls" className="w-full max-w-[min(100%,calc(100dvh-17rem),460px)] space-y-2 shrink-0">
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            id="btn-play-resign"
                            type="button"
                            onClick={handleResignEngineGame}
                            disabled={isDrawPending}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-800/80 bg-rose-950/70 px-3 py-2.5 text-xs font-bold text-rose-200 transition-colors hover:bg-rose-900 disabled:opacity-40 cursor-pointer shadow-sm"
                          >
                            <Flag className="h-4 w-4" />
                            <span>Resign</span>
                          </button>
                          <button
                            id="btn-play-draw"
                            type="button"
                            onClick={handleOfferDraw}
                            disabled={isEngineThinking || animatingEnginePiece !== null || isDrawPending || currentTurn !== playerColor}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-700/60 bg-amber-950/50 px-3 py-2.5 text-xs font-bold text-amber-200 transition-colors hover:bg-amber-900/70 disabled:opacity-40 cursor-pointer shadow-sm"
                          >
                            <Swords className="h-4 w-4" />
                            <span>Draw</span>
                          </button>
                          <button
                            id="btn-play-undo"
                            type="button"
                            onClick={handleUndoMoveEngine}
                            disabled={!canTakeback || isDrawPending}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-xs font-bold text-zinc-200 transition-colors hover:bg-zinc-700 disabled:opacity-40 cursor-pointer shadow-sm"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-color)',
                            }}
                          >
                            <Undo2 className="h-4 w-4" />
                            <span>Takeback</span>
                          </button>
                        </div>
                        {drawNotice && (
                          <p
                            role="status"
                            aria-live="polite"
                            className="rounded-xl border border-zinc-700 bg-[#111319] px-3 py-2 text-center text-xs text-zinc-300 animate-fadeIn"
                            style={{
                              backgroundColor: 'var(--bg-card-subtle)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-color)',
                            }}
                          >
                            {drawNotice}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Game Result Card */}
                    {gameResult && (
                      <section
                        aria-labelledby="engine-game-result-title"
                        aria-live="polite"
                        className={`w-full max-w-[min(100%,calc(100dvh-17rem),460px)] rounded-2xl border p-4 text-center shadow-xl animate-fadeIn ${
                          gameResult === 'player'
                            ? 'border-emerald-400/60 bg-emerald-950/70 shadow-emerald-950/30'
                            : gameResult === 'engine'
                            ? 'border-rose-400/60 bg-rose-950/60 shadow-rose-950/30'
                            : 'border-amber-300/50 bg-amber-950/50 shadow-amber-950/30'
                        }`}
                      >
                        <div className="relative mx-auto mb-2 flex h-10 w-12 items-center justify-center">
                          <Star className={`absolute left-0 h-3.5 w-3.5 animate-celebration-left ${gameResult === 'player' ? 'text-emerald-300' : 'text-rose-300'}`} />
                          <Sparkles className={`h-8 w-8 animate-winner-pop ${gameResult === 'player' ? 'text-emerald-300' : gameResult === 'engine' ? 'text-rose-300' : 'text-amber-300'}`} />
                          <Star className={`absolute right-0 h-3.5 w-3.5 animate-celebration-right ${gameResult === 'player' ? 'text-lime-300' : 'text-amber-300'}`} />
                        </div>
                        <h2
                          id="engine-game-result-title"
                          className={`text-xl sm:text-2xl font-black ${
                            gameResult === 'player'
                              ? 'text-emerald-300'
                              : gameResult === 'engine'
                              ? 'text-rose-300'
                              : 'text-amber-200'
                          }`}
                        >
                          {gameResult === 'player' ? 'You Won!!' : gameResult === 'engine' ? 'Engine Won' : 'Game Draw'}
                        </h2>
                        <p className="mt-1 text-xs text-zinc-200">
                          {didPlayerResign
                            ? 'You resigned. Stockfish wins.'
                            : gameResult === 'draw'
                            ? 'The game ended in a draw.'
                            : 'Checkmate. Well played.'}
                        </p>
                        <div className="mt-3 flex flex-col justify-center gap-2 sm:flex-row">
                          <button
                            id="btn-play-again"
                            type="button"
                            onClick={() => openEngineSetup('time')}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-amber-300 cursor-pointer shadow-md"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Play Again
                          </button>
                          <button
                            id="btn-analyze-completed-game"
                            type="button"
                            onClick={handleAnalyzeCompletedGame}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-zinc-950 transition-colors hover:bg-cyan-400 cursor-pointer shadow-md"
                          >
                            <TrendingUp className="h-3.5 w-3.5" />
                            Analyze the Game
                          </button>
                          <button
                            id="btn-exit-game-menu"
                            type="button"
                            onClick={onClose}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-600 bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-100 transition-colors hover:bg-zinc-700 cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-color)',
                            }}
                          >
                            <X className="h-3.5 w-3.5" />
                            Exit
                          </button>
                        </div>
                      </section>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* OPTION 4: PUZZLES */}
            {activeTab === 'puzzles' && (
              <OpeningPuzzlesSection
                currentFen={boardFen}
                onUpdateBoardFen={handleUpdateBoardFenFromPuzzles}
                onSetIsFlipped={setIsFlipped}
                onRegisterMoveAttempt={(fn) => {
                  onPuzzleMoveAttemptRef.current = fn;
                }}
                onPuzzleMoveFeedback={setPuzzleMoveFeedback}
                onPuzzleInteractionLockChange={setIsPuzzleInteractionLocked}
                onPuzzleScreenChange={setIsPuzzleActive}
                initialOpeningId={initialOpeningId}
                initialVariationId={initialVariationId}
                onOpenChatAiWithFen={onOpenChatAiWithFen}
                onPreviewFenChange={(fen) => setPreviewFen(fen)}
                onPuzzleSolved={onPracticeActivity}
                username={username}
                boardTheme={boardTheme}
              />
            )}

            {/* OPTION 5: SOLO CHESS (LOCAL TWO-PLAYER MODE) */}
            {activeTab === 'solo' && (
              <SoloChessSection
                boardTheme={boardTheme}
                onGoToAppHome={() => {
                  handleReturnToPracticeHome();
                  onClose();
                }}
                onReturnToPracticeHome={handleReturnToPracticeHome}
                onGameCompleted={onPracticeActivity}
              />
            )}
          </div>
          </>
          )}
        </div>

        {/* Modal Footer */}
        <div className={`${isEngineBoardFullscreen || isCompletedGameReviewOpen ? 'hidden ' : ''}flex shrink-0 items-center justify-between border-t border-zinc-800 bg-[#10121a] px-5 py-3 text-xs text-zinc-400`}>
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <span>Stockfish 19 engine • Position analysis</span>
          </div>

          <div className="flex items-center gap-3">
            <a href="/engine/README.md" target="_blank" rel="noreferrer" className="text-cyan-300 underline-offset-2 hover:underline">
              Engine source
            </a>
            <a href="/engine/Copying.txt" target="_blank" rel="noreferrer" className="text-cyan-300 underline-offset-2 hover:underline">
              GPLv3 license
            </a>
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              Close Practice
            </button>
          </div>
        </div>
      </div>
    </div>

    {/* Personalized Play With Engine Result Celebration Overlay */}
    <CelebrationOverlay
      isOpen={
        Boolean(gameResult) &&
        isEngineBoardFullscreen &&
        !isCompletedGameReviewOpen &&
        !engineCelebrationDismissed
      }
      type={
        gameResult === 'player'
          ? 'engine_win'
          : gameResult === 'engine'
          ? 'engine_loss'
          : 'engine_draw'
      }
      userName={username}
      reason={
        didPlayerResign
          ? 'You resigned. Stockfish wins.'
          : gameResult === 'draw'
          ? 'The game ended in a draw.'
          : gameResult === 'player'
          ? `Victory against Stockfish Level ${engineLevel}!`
          : `Stockfish Level ${engineLevel} won this match.`
      }
      onClose={() => setEngineCelebrationDismissed(true)}
      actions={[
        {
          id: 'btn-engine-celebration-analyze',
          label: 'Analyze Game',
          onClick: () => {
            setEngineCelebrationDismissed(true);
            void handleAnalyzeCompletedGame();
          },
          variant: 'accent',
          icon: <Sparkles className="h-4 w-4" />,
        },
        {
          id: 'btn-engine-celebration-play-again',
          label: 'Play Again',
          onClick: () => {
            setEngineCelebrationDismissed(true);
            openEngineSetup('time');
          },
          variant: 'primary',
          icon: <RotateCcw className="h-4 w-4" />,
        },
        {
          id: 'btn-engine-celebration-home',
          label: 'Home',
          onClick: () => {
            setEngineCelebrationDismissed(true);
            handleReturnToPracticeHome();
            onClose();
          },
          variant: 'secondary',
          icon: <Home className="h-4 w-4" />,
        },
      ]}
    />
    </>
  );
};
