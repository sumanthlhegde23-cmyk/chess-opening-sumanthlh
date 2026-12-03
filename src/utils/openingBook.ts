import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import { openings } from '../data/openings';
import { EXPLORER_DATABASE } from '../data/openingExplorerData';

export interface BookMoveLookupResult {
  isBook: boolean;
  openingName?: string;
}

export interface MoveMovementDetails {
  pieceType: PieceSymbol;
  pieceName: string;
  color: Color;
  colorName: 'White' | 'Black';
  from: Square;
  to: Square;
  san: string;
  isCapture: boolean;
  capturedPieceName: string | null;
  isEnPassant: boolean;
  castling: 'kingside' | 'queenside' | null;
  promotionPieceName: string | null;
  summaryText: string;
}

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

function normalizeFenKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  // First 3 fields (piece placement, turn, castling) + normalized ep (ignore ep when not a legal capture)
  const placement = parts[0] || '';
  const turn = parts[1] || 'w';
  const castling = parts[2] || '-';
  return `${placement} ${turn} ${castling}`;
}

function normalizeSan(san: string): string {
  return san.replace(/[+#!?]+$/g, '').trim();
}

interface BookIndex {
  movesByFen: Map<string, Set<string>>;
  openingByFen: Map<string, string>;
}

let cachedBookIndex: BookIndex | null = null;

function buildOpeningBookIndex(): BookIndex {
  if (cachedBookIndex) return cachedBookIndex;

  const movesByFen = new Map<string, Set<string>>();
  const openingByFen = new Map<string, string>();

  const addBookMove = (fenBefore: string, san: string, openingLabel?: string) => {
    const key = normalizeFenKey(fenBefore);
    let set = movesByFen.get(key);
    if (!set) {
      set = new Set<string>();
      movesByFen.set(key, set);
    }
    set.add(normalizeSan(san));
    if (openingLabel && !openingByFen.has(key)) {
      openingByFen.set(key, openingLabel);
    }
  };

  // 1. Index all 384 opening variations from the existing openings database
  for (const opening of openings) {
    for (const variation of opening.variations) {
      const chess = new Chess();
      const label = `${opening.name}: ${variation.name}`;
      for (const rawMove of variation.moves) {
        const fenBefore = chess.fen();
        try {
          const applied = chess.move(rawMove);
          if (!applied) break;
          addBookMove(fenBefore, applied.san, label);
          const afterKey = normalizeFenKey(chess.fen());
          if (!openingByFen.has(afterKey)) {
            openingByFen.set(afterKey, label);
          }
        } catch {
          break;
        }
      }
    }
  }

  // 2. Index all curated positions & master moves from EXPLORER_DATABASE
  for (const entry of Object.values(EXPLORER_DATABASE)) {
    const fenPrefix = entry.fenPrefix;
    const allPlatformMoves = [...(entry.moves['chess.com'] || []), ...(entry.moves.lichess || [])];
    for (const m of allPlatformMoves) {
      addBookMove(fenPrefix, m.san, m.name || entry.openingName);
    }
  }

  cachedBookIndex = { movesByFen, openingByFen };
  return cachedBookIndex;
}

/**
 * Checks whether playing `san` from `fenBefore` is a recognized opening-theory Book Move
 * in the app's opening database (supporting variations and transpositions).
 */
export function isOpeningBookMove(
  fenBefore: string,
  san: string,
  fenAfter?: string
): BookMoveLookupResult {
  const index = buildOpeningBookIndex();
  const key = normalizeFenKey(fenBefore);
  const allowed = index.movesByFen.get(key);
  if (!allowed) {
    return { isBook: false };
  }

  const normalized = normalizeSan(san);
  if (!allowed.has(normalized)) {
    return { isBook: false };
  }

  const openingName =
    (fenAfter ? index.openingByFen.get(normalizeFenKey(fenAfter)) : undefined) ||
    index.openingByFen.get(key);

  return { isBook: true, openingName };
}

/**
 * Produces exact, human-readable piece movement details for any legal chess move
 * (handling Pawns, Knights, Bishops, Rooks, Queens, Kings, captures, en passant, castling, and promotion).
 */
export function describePieceMovement(
  fenBefore: string,
  san: string,
  fallbackFrom?: Square,
  fallbackTo?: Square
): MoveMovementDetails {
  try {
    const chess = new Chess(fenBefore);
    const color = chess.turn();
    const colorName: 'White' | 'Black' = color === 'w' ? 'White' : 'Black';
    const move = chess.move(san);
    if (move) {
      const pieceName = PIECE_NAMES[move.piece] || 'Piece';
      const capturedPieceName = move.captured ? PIECE_NAMES[move.captured] || 'Piece' : null;
      const promotionPieceName = move.promotion
        ? PIECE_NAMES[move.promotion as PieceSymbol] || 'Queen'
        : null;
      const isEnPassant = move.flags.includes('e');
      const castling: 'kingside' | 'queenside' | null = move.flags.includes('k')
        ? 'kingside'
        : move.flags.includes('q')
        ? 'queenside'
        : null;

      let summaryText = '';
      if (castling === 'kingside') {
        const rookMove = color === 'w' ? 'h1 → f1' : 'h8 → f8';
        summaryText = `${colorName} Kingside Castling: King ${move.from} → ${move.to}, Rook ${rookMove} (${move.san})`;
      } else if (castling === 'queenside') {
        const rookMove = color === 'w' ? 'a1 → d1' : 'a8 → d8';
        summaryText = `${colorName} Queenside Castling: King ${move.from} → ${move.to}, Rook ${rookMove} (${move.san})`;
      } else if (promotionPieceName) {
        const capturePart = capturedPieceName
          ? ` captured ${color === 'w' ? 'Black' : 'White'} ${capturedPieceName} on ${move.to} and`
          : ` moved ${move.from} → ${move.to} and`;
        summaryText = `${colorName} Pawn${capturePart} promoted to ${promotionPieceName} (${move.san})`;
      } else if (isEnPassant) {
        summaryText = `${colorName} Pawn captured ${color === 'w' ? 'Black' : 'White'} Pawn en passant (${move.from} → ${move.to}, ${move.san})`;
      } else if (capturedPieceName) {
        summaryText = `${colorName} ${pieceName} captured ${color === 'w' ? 'Black' : 'White'} ${capturedPieceName} (${move.from} → ${move.to}, ${move.san})`;
      } else {
        summaryText = `${colorName} ${pieceName} moved from ${move.from} → ${move.to} (${move.san})`;
      }

      return {
        pieceType: move.piece,
        pieceName,
        color,
        colorName,
        from: move.from as Square,
        to: move.to as Square,
        san: move.san,
        isCapture: Boolean(move.captured),
        capturedPieceName,
        isEnPassant,
        castling,
        promotionPieceName,
        summaryText,
      };
    }
  } catch {
    // Fallback below
  }

  return {
    pieceType: 'p',
    pieceName: 'Piece',
    color: 'w',
    colorName: 'White',
    from: fallbackFrom || 'e2',
    to: fallbackTo || 'e4',
    san,
    isCapture: san.includes('x'),
    capturedPieceName: null,
    isEnPassant: false,
    castling: san === 'O-O' ? 'kingside' : san === 'O-O-O' ? 'queenside' : null,
    promotionPieceName: null,
    summaryText: `Moved ${fallbackFrom || '?'} → ${fallbackTo || '?'} (${san})`,
  };
}
