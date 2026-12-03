import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Chess, PieceSymbol, Square } from 'chess.js';
import { ChessPiece } from './ChessPiece';
import { boardThemes, BoardTheme } from '../utils/boardThemes';
import { chessAudio } from '../utils/sound';
import {
  isLegalPromotionMove,
  useChessboardDrag,
} from '../utils/boardDrag';
import {
  CLASSIFICATION_META,
  MoveClassification,
} from '../utils/moveClassifier';
import { MoveClassificationIcon } from './MoveClassificationSummaryTable';

interface ChessboardProps {
  fen: string;
  flipped?: boolean;
  theme?: string;
  lastMove?: { from: string; to: string } | null;
  moveClassification?: MoveClassification | null;
  showMoveArrow?: boolean;
  suggestedMoveArrow?: { from: string; to: string } | null;
  interactive?: boolean;
  trainingMode?: boolean;
  expectedNextMove?: string; // SAN e.g. "Nf3"
  onMoveAttempt?: (from: string, to: string, san: string, isCorrect: boolean) => void;
  className?: string;
}

const PROMOTION_PIECES: PieceSymbol[] = ['q', 'r', 'b', 'n'];

function squareToPercentCenter(square: string, flipped: boolean): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = 8 - parseInt(square[1], 10);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return {
    x: (col + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
  };
}

export const Chessboard: React.FC<ChessboardProps> = ({
  fen,
  flipped = false,
  theme = 'emerald',
  lastMove = null,
  moveClassification = null,
  showMoveArrow = false,
  suggestedMoveArrow = null,
  interactive = true,
  trainingMode = false,
  expectedNextMove,
  onMoveAttempt,
  className = '',
}) => {
  const currentTheme: BoardTheme = boardThemes[theme] || boardThemes.maple || boardThemes.emerald;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [feedbackEffect, setFeedbackEffect] = useState<'success' | 'deviation' | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: 'w' | 'b';
  } | null>(null);

  // Initialize a chess.js instance based on current FEN to compute legal moves & check state
  const chessInstance = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const inCheck = chessInstance.inCheck();
  const turn = chessInstance.turn();

  // Find king square if in check
  const kingInCheckSquare = useMemo(() => {
    if (!inCheck) return null;
    const board = chessInstance.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === 'k' && p.color === turn) {
          const file = String.fromCharCode(97 + c);
          const rank = 8 - r;
          return `${file}${rank}` as Square;
        }
      }
    }
    return null;
  }, [inCheck, chessInstance, turn]);

  // Compute legal destination squares for currently selected square
  const legalDestinations = useMemo(() => {
    if (!selectedSquare || !interactive) return [];
    try {
      const moves = chessInstance.moves({ square: selectedSquare, verbose: true });
      return moves.map((m) => m.to as Square);
    } catch {
      return [];
    }
  }, [selectedSquare, chessInstance, interactive]);

  // Clear selection and promotion dialog when FEN changes
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
  }, [fen]);

  const executeLegalMove = useCallback(
    (from: Square, to: Square, promotionPiece?: PieceSymbol): boolean => {
      if (!interactive) return false;
      const moves = chessInstance.moves({ square: from, verbose: true });
      const matchingMoves = moves.filter((m) => m.to === to);
      if (matchingMoves.length === 0) return false;

      // If this is a pawn promotion and the user hasn't picked a piece yet, open promotion chooser
      if (!promotionPiece && isLegalPromotionMove(fen, from, to)) {
        const piece = chessInstance.get(from);
        setPendingPromotion({
          from,
          to,
          color: piece?.color || turn,
        });
        setSelectedSquare(null);
        return true;
      }

      const matchedMove = promotionPiece
        ? matchingMoves.find((m) => m.promotion === promotionPiece) || matchingMoves[0]
        : matchingMoves[0];

      if (!matchedMove) return false;

      const isCorrect = expectedNextMove ? matchedMove.san === expectedNextMove : true;

      if (matchedMove.captured) {
        chessAudio.playCapture();
      } else {
        chessAudio.playMove();
      }

      // Only display "Correct Move!" / "Alternative Move" feedback during explicit guided training mode
      // Never spam "Correct Move!" on every ordinary move in Solo Chess or free play
      if (trainingMode && expectedNextMove) {
        if (isCorrect) {
          setFeedbackEffect('success');
          setTimeout(() => setFeedbackEffect(null), 600);
        } else {
          setFeedbackEffect('deviation');
          setTimeout(() => setFeedbackEffect(null), 700);
        }
      }

      if (onMoveAttempt) {
        onMoveAttempt(from, to, matchedMove.san, isCorrect);
      }

      setSelectedSquare(null);
      setPendingPromotion(null);
      return true;
    },
    [interactive, chessInstance, fen, turn, trainingMode, expectedNextMove, onMoveAttempt]
  );

  const canDragPiece = useCallback(
    (_square: Square, piece: { type: PieceSymbol; color: 'w' | 'b' }) => {
      if (!interactive || pendingPromotion) return false;
      if (chessInstance.isGameOver()) return false;
      return piece.color === turn;
    },
    [interactive, pendingPromotion, chessInstance, turn]
  );

  const {
    dragState,
    floatingRef,
    handlePiecePointerDown,
    shouldSuppressClick,
  } = useChessboardDrag({
    boardRef,
    flipped,
    enabled: interactive && !pendingPromotion,
    resetKey: fen,
    canDragPiece,
    onDragStartSelect: (sq) => setSelectedSquare(sq),
    onDropMove: (from, to) => executeLegalMove(from, to),
  });

  const handleSquareClick = useCallback(
    (square: Square) => {
      if (!interactive || pendingPromotion) return;
      if (shouldSuppressClick()) return;

      // If already selected the same square, deselect
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }

      // If another piece is already selected, try to execute the move
      if (selectedSquare) {
        if (executeLegalMove(selectedSquare, square)) {
          return;
        }
      }

      // Otherwise, select the square if it has a piece of the active side
      const piece = chessInstance.get(square);
      if (piece) {
        if ((trainingMode || piece.color !== turn) && piece.color !== turn) {
          return;
        }
        setSelectedSquare(square);
      } else {
        setSelectedSquare(null);
      }
    },
    [
      interactive,
      pendingPromotion,
      shouldSuppressClick,
      selectedSquare,
      executeLegalMove,
      chessInstance,
      trainingMode,
      turn,
    ]
  );

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];

  const displayFiles = flipped ? [...files].reverse() : files;
  const displayRanks = flipped ? [...ranks].reverse() : ranks;

  return (
    <div
      ref={boardRef}
      id="chessboard-container"
      className={`relative select-none aspect-square w-full max-w-[540px] mx-auto rounded-xl shadow-2xl border-4 ${
        currentTheme.frameClass || 'border-[#272b35]'
      } overflow-hidden bg-[#181a20] transition-all duration-300 ${
        interactive ? 'touch-none' : ''
      } ${className}`}
      style={
        currentTheme.boardImage
          ? {
              backgroundImage: `url(${currentTheme.boardImage})`,
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
            }
          : undefined
      }
    >
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayRanks.map((rank, rankIdx) =>
          displayFiles.map((file, fileIdx) => {
            const square = `${file}${rank}` as Square;
            const isLight = (file.charCodeAt(0) - 97 + parseInt(rank, 10)) % 2 !== 0;
            const piece = chessInstance.get(square);

            const isSelected = selectedSquare === square;
            const isLegalDest = legalDestinations.includes(square);
            const isLastMoveFrom = lastMove?.from === square;
            const isLastMoveTo = lastMove?.to === square;
            const isLastMoveSquare = isLastMoveFrom || isLastMoveTo;
            const isKingInCheck = kingInCheckSquare === square;
            const isBeingDragged = dragState?.from === square;
            const isDragHover =
              dragState && !dragState.isReturning && dragState.hoverSquare === square;

            // Classification-aware square highlights during analysis
            const moveHighlightClass =
              isLastMoveTo && moveClassification
                ? CLASSIFICATION_META[moveClassification].squareHighlightClass
                : isLastMoveFrom && (moveClassification || showMoveArrow)
                ? 'bg-amber-400/35 ring-2 ring-amber-300/80 ring-inset'
                : isLastMoveSquare
                ? currentTheme.highlightSquare
                : '';

            // Base square background (transparent if wood image board, otherwise solid theme color)
            const squareBaseBg = currentTheme.boardImage
              ? 'bg-transparent'
              : isLight
              ? currentTheme.lightSquare
              : currentTheme.darkSquare;

            // Coordinate labels (show rank on first column, file on last row)
            const showRank = fileIdx === 0;
            const showFile = rankIdx === 7;

            const coordTextColor = isLight
              ? currentTheme.coordinateLight || 'text-zinc-600'
              : currentTheme.coordinateDark || 'text-zinc-300';

            return (
              <div
                key={square}
                id={`square-${square}`}
                onClick={() => handleSquareClick(square)}
                onPointerDown={(e) => {
                  if (piece) {
                    handlePiecePointerDown(e, square, piece);
                  }
                }}
                className={`relative w-full h-full flex items-center justify-center cursor-pointer transition-colors duration-150 ${squareBaseBg} ${moveHighlightClass} ${
                  isSelected ? currentTheme.selectSquare : ''
                } ${
                  isDragHover ? 'ring-3 ring-amber-300/90 ring-inset' : ''
                } ${
                  isKingInCheck ? 'bg-red-500/60 ring-4 ring-red-600 ring-inset' : ''
                }`}
              >
                {/* Destination Square Classification Badge (Chess.com style) */}
                {isLastMoveTo && moveClassification && (
                  <div
                    data-testid="square-classification-badge"
                    className="pointer-events-none absolute -top-0.5 -right-0.5 z-30 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
                  >
                    <MoveClassificationIcon classification={moveClassification} size="sm" />
                  </div>
                )}
                {/* Legal destination indicators */}
                {isLegalDest && (
                  <div
                    className={`absolute z-20 pointer-events-none rounded-full ${
                      piece
                        ? 'w-full h-full ring-4 ring-black/25 ring-inset bg-black/10'
                        : 'w-3.5 h-3.5 bg-black/25'
                    }`}
                  />
                )}

                {/* Coordinate label: Rank */}
                {showRank && (
                  <span
                    className={`absolute top-0.5 left-1 text-[10px] font-mono font-bold pointer-events-none select-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)] ${coordTextColor}`}
                  >
                    {rank}
                  </span>
                )}

                {/* Coordinate label: File */}
                {showFile && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-bold pointer-events-none select-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)] ${coordTextColor}`}
                  >
                    {file}
                  </span>
                )}

                {/* Piece rendering (hidden from origin while floating in drag overlay) */}
                {piece && (
                  <div
                    className={`w-[90%] h-[90%] relative z-10 flex items-center justify-center transition-transform select-none pointer-events-none ${
                      isBeingDragged ? 'opacity-20 scale-90' : ''
                    } ${isSelected && !isBeingDragged ? 'scale-105 drop-shadow-xl' : ''}`}
                  >
                    <ChessPiece type={piece.type} color={piece.color} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Directional Piece Movement & Engine Best-Move Suggestion Arrows */}
      {((showMoveArrow && lastMove && lastMove.from !== lastMove.to) ||
        (suggestedMoveArrow && suggestedMoveArrow.from !== suggestedMoveArrow.to)) && (() => {
        const shortenLine = (fromSq: string, toSq: string, shortenEnd = 3.0) => {
          const fromPt = squareToPercentCenter(fromSq, flipped);
          const toPt = squareToPercentCenter(toSq, flipped);
          const dx = toPt.x - fromPt.x;
          const dy = toPt.y - fromPt.y;
          const len = Math.hypot(dx, dy) || 1;
          return {
            x1: fromPt.x,
            y1: fromPt.y,
            x2: toPt.x - (dx / len) * shortenEnd,
            y2: toPt.y - (dy / len) * shortenEnd,
          };
        };

        const playedLine =
          showMoveArrow && lastMove && lastMove.from !== lastMove.to
            ? shortenLine(lastMove.from, lastMove.to, 2.8)
            : null;
        const playedColor = moveClassification
          ? CLASSIFICATION_META[moveClassification].arrowColor
          : '#f59e0b';

        const suggestedLine =
          suggestedMoveArrow && suggestedMoveArrow.from !== suggestedMoveArrow.to
            ? shortenLine(suggestedMoveArrow.from, suggestedMoveArrow.to, 3.0)
            : null;

        return (
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          >
            <defs>
              <marker
                id="analysis-move-arrowhead"
                markerWidth="3.6"
                markerHeight="3.6"
                refX="2.1"
                refY="1.8"
                orient="auto"
              >
                <polygon points="0 0, 3.6 1.8, 0 3.6" fill={playedColor} fillOpacity="0.88" />
              </marker>
              <marker
                id="suggested-best-move-arrowhead"
                markerWidth="4.0"
                markerHeight="4.0"
                refX="2.2"
                refY="2.0"
                orient="auto"
              >
                <polygon points="0 0, 4.0 2.0, 0 4.0" fill="#14b8a6" fillOpacity="0.96" />
              </marker>
            </defs>

            {/* Played move arrow (sleek, thinner) */}
            {playedLine && (
              <g opacity={suggestedLine ? 0.65 : 0.9}>
                <line
                  x1={playedLine.x1}
                  y1={playedLine.y1}
                  x2={playedLine.x2}
                  y2={playedLine.y2}
                  stroke="rgba(0,0,0,0.35)"
                  strokeWidth="2.0"
                  strokeLinecap="round"
                />
                <line
                  x1={playedLine.x1}
                  y1={playedLine.y1}
                  x2={playedLine.x2}
                  y2={playedLine.y2}
                  stroke={playedColor}
                  strokeWidth="1.35"
                  strokeLinecap="round"
                  markerEnd="url(#analysis-move-arrowhead)"
                />
              </g>
            )}

            {/* Engine Best-Move Suggestion Arrow (thin contrasting teal, clear on light & dark squares) */}
            {suggestedLine && (
              <g data-testid="engine-best-move-arrow">
                <line
                  x1={suggestedLine.x1}
                  y1={suggestedLine.y1}
                  x2={suggestedLine.x2}
                  y2={suggestedLine.y2}
                  stroke="rgba(0,0,0,0.48)"
                  strokeWidth="2.15"
                  strokeLinecap="round"
                />
                <line
                  x1={suggestedLine.x1}
                  y1={suggestedLine.y1}
                  x2={suggestedLine.x2}
                  y2={suggestedLine.y2}
                  stroke="#14b8a6"
                  strokeOpacity="0.96"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  markerEnd="url(#suggested-best-move-arrowhead)"
                />
              </g>
            )}
          </svg>
        );
      })()}

      {/* Top-Right Book Move Indicator on the Chessboard */}
      {moveClassification === 'book' && (
        <div
          data-testid="board-book-move-indicator"
          className="pointer-events-none absolute right-2 top-2 z-30 inline-flex items-center gap-1.5 rounded-full border border-[#c4925e]/80 bg-[#3d2612]/90 px-2.5 py-1 text-[11px] font-bold text-amber-100 shadow-lg backdrop-blur-xs"
        >
          <MoveClassificationIcon classification="book" size="xs" />
          <span>Book Move</span>
        </div>
      )}

      {/* Chess.com-style Floating Dragged Piece Layer */}
      {dragState && (
        <div
          ref={floatingRef}
          data-testid="floating-drag-piece"
          aria-hidden="true"
          style={{
            width: `${dragState.squareSize}px`,
            height: `${dragState.squareSize}px`,
            willChange: 'transform',
          }}
          className="pointer-events-none absolute left-0 top-0 z-50 flex items-center justify-center p-0.5 drop-shadow-[0_14px_20px_rgba(0,0,0,0.55)]"
        >
          <ChessPiece type={dragState.piece.type} color={dragState.piece.color} />
        </div>
      )}

      {/* Pawn Promotion Picker Overlay */}
      {pendingPromotion && (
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
              {PROMOTION_PIECES.map((promo) => (
                <button
                  key={promo}
                  type="button"
                  onClick={() =>
                    executeLegalMove(pendingPromotion.from, pendingPromotion.to, promo)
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
      )}

      {/* Success / Error flash overlay */}
      {feedbackEffect === 'success' && (
        <div className="absolute inset-0 pointer-events-none bg-emerald-500/20 ring-4 ring-emerald-400 ring-inset animate-pulse z-30 flex items-center justify-center">
          <div className="bg-emerald-900/90 text-emerald-200 border border-emerald-500 text-xs px-3 py-1.5 rounded-full font-semibold shadow-lg backdrop-blur-sm">
            Correct Move!
          </div>
        </div>
      )}
      {feedbackEffect === 'deviation' && (
        <div className="absolute inset-0 pointer-events-none bg-amber-500/15 ring-2 ring-amber-400/60 ring-inset z-30 flex items-center justify-center">
          <div className="bg-zinc-950/90 text-amber-200 border border-amber-500/50 text-xs px-3 py-1.5 rounded-full font-semibold shadow-lg backdrop-blur-sm">
            Alternative Move Played — Analyzing Refutation
          </div>
        </div>
      )}
    </div>
  );
};
