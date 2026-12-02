import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Chess, Color, PieceSymbol, Square } from 'chess.js';

export interface DraggablePieceInfo {
  type: PieceSymbol;
  color: Color;
}

export interface BoardRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ActiveDragVisualState {
  from: Square;
  piece: DraggablePieceInfo;
  squareSize: number;
  isReturning: boolean;
  hoverSquare: Square | null;
}

/**
 * Pure coordinate mapper: converts a viewport pointer coordinate into a chess Square
 * accounting for board position, responsive size, and White/Black orientation.
 * Returns null if the pointer is outside the board bounds.
 */
export function getSquareFromPoint(
  clientX: number,
  clientY: number,
  boardRect: BoardRectLike,
  flipped: boolean
): Square | null {
  if (boardRect.width <= 0 || boardRect.height <= 0) return null;

  const relX = clientX - boardRect.left;
  const relY = clientY - boardRect.top;

  if (relX < 0 || relY < 0 || relX >= boardRect.width || relY >= boardRect.height) {
    return null;
  }

  const col = Math.min(7, Math.max(0, Math.floor((relX / boardRect.width) * 8)));
  const row = Math.min(7, Math.max(0, Math.floor((relY / boardRect.height) * 8)));

  const fileIdx = flipped ? 7 - col : col;
  const rankIdx = flipped ? 7 - row : row;

  const file = String.fromCharCode(97 + fileIdx);
  const rank = 8 - rankIdx;
  return `${file}${rank}` as Square;
}

/**
 * Pure coordinate helper: computes the pixel center of a square relative to the board container.
 * Used for smooth snap-back animations when an illegal or cancelled drop occurs.
 */
export function getSquareCenterInBoard(
  square: Square,
  boardRect: BoardRectLike,
  flipped: boolean
): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = 8 - parseInt(square[1], 10);

  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;

  const sqW = boardRect.width / 8;
  const sqH = boardRect.height / 8;

  return {
    x: (col + 0.5) * sqW,
    y: (row + 0.5) * sqH,
  };
}

/**
 * Returns true if moving from `from` to `to` in `fen` is a legal pawn promotion move.
 */
export function isLegalPromotionMove(fen: string, from: Square, to: Square): boolean {
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ square: from, verbose: true });
    return moves.some((m) => m.to === to && Boolean(m.promotion));
  } catch {
    return false;
  }
}

interface UseChessboardDragOptions {
  boardRef: React.RefObject<HTMLDivElement | null>;
  flipped: boolean;
  enabled: boolean;
  resetKey: string; // e.g. FEN or tab key: clears stuck drag state on board change
  canDragPiece: (square: Square, piece: DraggablePieceInfo) => boolean;
  onDragStartSelect?: (square: Square) => void;
  onDropMove: (from: Square, to: Square) => boolean;
}

const DRAG_THRESHOLD_PX = 5;
const RETURN_ANIMATION_MS = 165;

/**
 * Chess.com-style unified Pointer Events drag-and-drop hook.
 * - Supports both mouse/trackpad and Android touchscreens via Pointer Events.
 * - Updates floating piece position directly via DOM transform (zero React re-renders per pixel).
 * - Preserves click-to-move seamlessly when pointer movement stays below the drag threshold.
 * - Smoothly animates piece back to origin on illegal drop, outside-board drop, or cancellation.
 */
export function useChessboardDrag({
  boardRef,
  flipped,
  enabled,
  resetKey,
  canDragPiece,
  onDragStartSelect,
  onDropMove,
}: UseChessboardDragOptions) {
  const [dragState, setDragState] = useState<ActiveDragVisualState | null>(null);
  const floatingRef = useRef<HTMLDivElement | null>(null);
  const returnTimerRef = useRef<number | null>(null);
  const suppressNextClickUntilRef = useRef<number>(0);

  // Store latest callbacks/props in refs so global pointer listeners never capture stale closures
  const latestRef = useRef({
    flipped,
    enabled,
    canDragPiece,
    onDragStartSelect,
    onDropMove,
  });
  latestRef.current = {
    flipped,
    enabled,
    canDragPiece,
    onDragStartSelect,
    onDropMove,
  };

  const sessionRef = useRef<{
    pointerId: number;
    pointerType: string;
    from: Square;
    piece: DraggablePieceInfo;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    hasMoved: boolean;
    squareSize: number;
    hoverSquare: Square | null;
  } | null>(null);

  const cleanupListenersRef = useRef<(() => void) | null>(null);

  const cancelActiveDrag = useCallback(() => {
    if (returnTimerRef.current !== null) {
      window.clearTimeout(returnTimerRef.current);
      returnTimerRef.current = null;
    }
    cleanupListenersRef.current?.();
    cleanupListenersRef.current = null;
    sessionRef.current = null;
    setDragState(null);
  }, []);

  // Reset drag state cleanly whenever board FEN / tab / enabled changes or component unmounts
  useEffect(() => {
    if (!enabled) {
      cancelActiveDrag();
    }
  }, [enabled, cancelActiveDrag]);

  useEffect(() => {
    // Only cancel an in-flight drag if the board position changed externally while dragging
    if (sessionRef.current?.hasMoved) {
      cancelActiveDrag();
    }
  }, [resetKey, cancelActiveDrag]);

  useEffect(() => {
    const handleBlur = () => cancelActiveDrag();
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('blur', handleBlur);
      cancelActiveDrag();
    };
  }, [cancelActiveDrag]);

  const positionFloatingPiece = useCallback(
    (clientX: number, clientY: number, squareSize: number, pointerType: string) => {
      const el = floatingRef.current;
      const board = boardRef.current;
      if (!el || !board) return;
      const rect = board.getBoundingClientRect();
      // Slight upward offset on touchscreens so the user's finger doesn't hide the piece
      const touchOffsetY = pointerType === 'touch' ? -squareSize * 0.32 : 0;
      const x = clientX - rect.left - squareSize / 2;
      const y = clientY - rect.top - squareSize / 2 + touchOffsetY;
      el.style.transition = 'none';
      el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(1.18)`;
    },
    [boardRef]
  );

  // Sync initial transform right after the floating element mounts
  useEffect(() => {
    const session = sessionRef.current;
    if (dragState && !dragState.isReturning && session && floatingRef.current) {
      positionFloatingPiece(
        session.currentX,
        session.currentY,
        session.squareSize,
        session.pointerType
      );
    }
  }, [dragState, positionFloatingPiece]);

  const startReturnAnimation = useCallback(
    (from: Square, squareSize: number) => {
      const board = boardRef.current;
      const el = floatingRef.current;
      if (!board || !el) {
        setDragState(null);
        return;
      }

      const rect = board.getBoundingClientRect();
      const originCenter = getSquareCenterInBoard(from, rect, latestRef.current.flipped);
      const targetX = originCenter.x - squareSize / 2;
      const targetY = originCenter.y - squareSize / 2;

      setDragState((prev) => (prev ? { ...prev, isReturning: true, hoverSquare: null } : null));

      requestAnimationFrame(() => {
        if (floatingRef.current) {
          floatingRef.current.style.transition = `transform ${RETURN_ANIMATION_MS}ms cubic-bezier(0.2, 0.85, 0.25, 1)`;
          floatingRef.current.style.transform = `translate3d(${targetX}px, ${targetY}px, 0) scale(1)`;
        }
      });

      if (returnTimerRef.current !== null) {
        window.clearTimeout(returnTimerRef.current);
      }
      returnTimerRef.current = window.setTimeout(() => {
        returnTimerRef.current = null;
        setDragState(null);
      }, RETURN_ANIMATION_MS + 15);
    },
    [boardRef]
  );

  const handlePiecePointerDown = useCallback(
    (e: React.PointerEvent, square: Square, piece: DraggablePieceInfo) => {
      if (!latestRef.current.enabled) return;
      // Ignore right/middle mouse buttons
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!latestRef.current.canDragPiece(square, piece)) return;

      const board = boardRef.current;
      if (!board) return;

      // Cancel any previous unfinished return animation
      if (returnTimerRef.current !== null) {
        window.clearTimeout(returnTimerRef.current);
        returnTimerRef.current = null;
        setDragState(null);
      }
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;

      const rect = board.getBoundingClientRect();
      const squareSize = rect.width / 8;

      sessionRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        from: square,
        piece,
        startX: e.clientX,
        startY: e.clientY,
        currentX: e.clientX,
        currentY: e.clientY,
        hasMoved: false,
        squareSize,
        hoverSquare: square,
      };

      const onPointerMove = (moveEvent: PointerEvent) => {
        const session = sessionRef.current;
        if (!session || moveEvent.pointerId !== session.pointerId) return;

        session.currentX = moveEvent.clientX;
        session.currentY = moveEvent.clientY;

        if (!session.hasMoved) {
          const dx = moveEvent.clientX - session.startX;
          const dy = moveEvent.clientY - session.startY;
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
            return;
          }
          session.hasMoved = true;
          latestRef.current.onDragStartSelect?.(session.from);
          setDragState({
            from: session.from,
            piece: session.piece,
            squareSize: session.squareSize,
            isReturning: false,
            hoverSquare: session.from,
          });
        }

        // Prevent scroll / selection while actively dragging
        if (moveEvent.cancelable) {
          moveEvent.preventDefault();
        }

        positionFloatingPiece(
          moveEvent.clientX,
          moveEvent.clientY,
          session.squareSize,
          session.pointerType
        );

        const currentBoard = boardRef.current;
        if (currentBoard) {
          const currentRect = currentBoard.getBoundingClientRect();
          const touchOffsetY = session.pointerType === 'touch' ? -session.squareSize * 0.32 : 0;
          const hovered = getSquareFromPoint(
            moveEvent.clientX,
            moveEvent.clientY + touchOffsetY,
            currentRect,
            latestRef.current.flipped
          );
          if (hovered !== session.hoverSquare) {
            session.hoverSquare = hovered;
            setDragState((prev) => (prev ? { ...prev, hoverSquare: hovered } : prev));
          }
        }
      };

      const finishPointer = (endEvent: PointerEvent, cancelled: boolean) => {
        const session = sessionRef.current;
        if (!session || endEvent.pointerId !== session.pointerId) return;

        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;
        sessionRef.current = null;

        if (!session.hasMoved) {
          // Pointer did not drag -> let normal click-to-move handle this tap/click
          return;
        }

        // Suppress the trailing synthetic click event fired after a drag release
        suppressNextClickUntilRef.current = Date.now() + 260;

        if (cancelled) {
          startReturnAnimation(session.from, session.squareSize);
          return;
        }

        const currentBoard = boardRef.current;
        if (!currentBoard) {
          setDragState(null);
          return;
        }

        const currentRect = currentBoard.getBoundingClientRect();
        const touchOffsetY = session.pointerType === 'touch' ? -session.squareSize * 0.32 : 0;
        const targetSquare = getSquareFromPoint(
          endEvent.clientX,
          endEvent.clientY + touchOffsetY,
          currentRect,
          latestRef.current.flipped
        );

        if (targetSquare && targetSquare !== session.from) {
          const accepted = latestRef.current.onDropMove(session.from, targetSquare);
          if (accepted) {
            setDragState(null);
            return;
          }
        }

        // Illegal move, same square, or released outside board -> smooth return animation
        startReturnAnimation(session.from, session.squareSize);
      };

      const onPointerUp = (upEvent: PointerEvent) => finishPointer(upEvent, false);
      const onPointerCancel = (cancelEvent: PointerEvent) => finishPointer(cancelEvent, true);

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);

      cleanupListenersRef.current = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
      };
    },
    [boardRef, positionFloatingPiece, startReturnAnimation]
  );

  const shouldSuppressClick = useCallback(() => {
    return Date.now() < suppressNextClickUntilRef.current;
  }, []);

  return {
    dragState,
    floatingRef,
    handlePiecePointerDown,
    shouldSuppressClick,
    cancelActiveDrag,
  };
}
