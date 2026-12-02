import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import {
  evaluatePositionTopMoves,
  formatEvalScore,
  PositionEvalResult,
} from './stockfishService';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface MoveClassificationMeta {
  key: MoveClassification;
  label: string;
  symbol: string;
  summaryLabel: string;
  badgeLabel: string;
  description: string;
  badgeClass: string;
  rowAccentClass: string;
  iconBgClass: string;
}

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
];

export const CLASSIFICATION_META: Record<MoveClassification, MoveClassificationMeta> = {
  brilliant: {
    key: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    summaryLabel: 'Brilliant Moves (!!)',
    badgeLabel: 'Brilliant (!!)',
    description: 'An exceptionally strong move involving a difficult tactical idea or sacrifice.',
    badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60',
    rowAccentClass: 'text-cyan-300',
    iconBgClass: 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300',
  },
  great: {
    key: 'great',
    label: 'Great',
    symbol: '!/!',
    summaryLabel: 'Great Moves (!/!)',
    badgeLabel: 'Great (!/!)',
    description: 'An outstanding, critical move that finds a uniquely strong continuation.',
    badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/60',
    rowAccentClass: 'text-sky-300',
    iconBgClass: 'bg-sky-500/20 border-sky-400/50 text-sky-300',
  },
  best: {
    key: 'best',
    label: 'Best',
    symbol: '=',
    summaryLabel: 'Best Moves',
    badgeLabel: 'Best Move',
    description: "The engine's top move or an equally strong continuation.",
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
    rowAccentClass: 'text-emerald-300',
    iconBgClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300',
  },
  good: {
    key: 'good',
    label: 'Good',
    symbol: '',
    summaryLabel: 'Good Moves',
    badgeLabel: 'Good Move',
    description: 'A sound move that maintains a reasonable position.',
    badgeClass: 'bg-lime-500/15 text-lime-200 border-lime-400/40',
    rowAccentClass: 'text-lime-300',
    iconBgClass: 'bg-lime-500/15 border-lime-400/40 text-lime-300',
  },
  inaccuracy: {
    key: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    summaryLabel: 'Inaccuracies (?!)',
    badgeLabel: 'Inaccuracy (?!)',
    description: 'A move that slightly worsens the position.',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
    rowAccentClass: 'text-amber-300',
    iconBgClass: 'bg-amber-500/20 border-amber-400/50 text-amber-300',
  },
  mistake: {
    key: 'mistake',
    label: 'Mistake',
    symbol: '?',
    summaryLabel: 'Mistakes (?)',
    badgeLabel: 'Mistake (?)',
    description: 'A move that significantly worsens the position.',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/60',
    rowAccentClass: 'text-orange-300',
    iconBgClass: 'bg-orange-500/20 border-orange-400/50 text-orange-300',
  },
  blunder: {
    key: 'blunder',
    label: 'Blunder',
    symbol: '??',
    summaryLabel: 'Blunders (??)',
    badgeLabel: 'Blunder (??)',
    description: 'A serious error that substantially damages the position.',
    badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/60',
    rowAccentClass: 'text-rose-300',
    iconBgClass: 'bg-rose-500/20 border-rose-400/50 text-rose-300',
  },
};

export interface MoveToClassifyInput {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  isUserMove: boolean;
}

export interface ClassifiedMoveResult {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  isUserMove: boolean;
  classification: MoveClassification;
  bestMoveSan: string | null;
  evalBeforeCp: number; // White's perspective
  evalAfterCp: number; // White's perspective
  evalBeforeLabel: string;
  evalAfterLabel: string;
  evalLossCp: number; // Mover's perspective (>= 0)
  winProbLoss: number; // Mover's perspective (0..100)
  isSacrifice: boolean;
  isOnlyMove: boolean;
}

export interface MoveClassificationSummary {
  counts: Record<MoveClassification, number>;
  totalUserMoves: number;
}

const MATERIAL_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Converts a centipawn/mate evaluation (from the MOVER's perspective) into a 0..100 expected win probability.
 * Uses the standard Lichess/Chess.com logistic curve so errors in equal positions weigh more heavily
 * than minor fluctuations in already-decided (+8 vs +7) positions.
 */
export function evalToWinProbability(evalMoverCp: number, mateMover?: number): number {
  if (mateMover !== undefined) {
    if (mateMover > 0) return 100;
    if (mateMover < 0) return 0;
    // mate === 0 means checkmate is already on the board
    return evalMoverCp >= 0 ? 100 : 0;
  }
  const clamped = Math.max(-1200, Math.min(1200, evalMoverCp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Checks whether a move involves a genuine tactical sacrifice:
 * - Placing a non-pawn piece (or high-value piece) on an attacked square where it is undefended or
 *   attacked by a lower-value piece, OR capturing a lower-value piece on a defended square, OR
 *   leaving a valuable piece en prise while launching a stronger tactical threat.
 */
function detectTacticalSacrifice(
  fenBefore: string,
  san: string,
  moverColor: Color
): boolean {
  try {
    const before = new Chess(fenBefore);
    const oppColor: Color = moverColor === 'w' ? 'b' : 'w';
    const move = before.move(san);
    if (!move) return false;

    // Immediate checkmate ends the game; the opponent cannot capture the mating piece.
    if (before.isCheckmate()) return false;

    const movedVal = MATERIAL_VALUES[move.piece];
    const capturedVal = move.captured ? MATERIAL_VALUES[move.captured] : 0;

    // 1. Moved piece (minor/rook/queen) lands on a square attacked by opponent
    if (movedVal >= 3) {
      const oppAttackers = before.attackers(move.to as Square, oppColor);
      if (oppAttackers.length > 0) {
        const ownDefenders = before.attackers(move.to as Square, moverColor);
        // Find cheapest opponent attacker
        let cheapestAttackerVal = 99;
        for (const sq of oppAttackers) {
          const p = before.get(sq);
          if (p) {
            const v = p.type === 'k' ? 10 : MATERIAL_VALUES[p.type];
            if (v < cheapestAttackerVal) cheapestAttackerVal = v;
          }
        }

        // Undefended piece placed en prise (and not simply capturing equal/greater material)
        if (ownDefenders.length === 0 && capturedVal < movedVal) {
          return true;
        }
        // Defended piece offered to a lower-value attacker (e.g., Rook/Queen/Knight to pawn or minor)
        if (cheapestAttackerVal < movedVal && capturedVal < movedVal - 1) {
          return true;
        }
        // Exchange or queen sacrifice capture on a defended square (e.g., Rxe6, Qxf7+, Bxh7+)
        if (capturedVal > 0 && movedVal >= capturedVal + 2) {
          return true;
        }
      }
    }

    // 2. Check if the move leaves another valuable piece (minor/rook/queen) newly undefended & attacked
    //    (e.g., ignoring a threat on a piece to play a stronger tactical counter-blow)
    const boardBefore = new Chess(fenBefore);
    const squares = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let r = 1; r <= 8; r++) {
      for (const f of squares) {
        const sq = `${f}${r}` as Square;
        if (sq === move.to) continue;
        const pieceAfter = before.get(sq);
        if (!pieceAfter || pieceAfter.color !== moverColor) continue;
        const val = MATERIAL_VALUES[pieceAfter.type];
        if (val < 3) continue;

        const attackedAfter = before.isAttacked(sq, oppColor);
        const defendedAfter = before.isAttacked(sq, moverColor);
        const wasAttackedBefore = boardBefore.isAttacked(sq, oppColor);
        if (attackedAfter && !defendedAfter && wasAttackedBefore && capturedVal < val) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Pure classification function given pre-move and post-move engine evaluations.
 * Exported directly so it can be unit-tested on exact edge cases.
 */
export function classifyMoveFromEvaluations(params: {
  fenBefore: string;
  fenAfter: string;
  san: string;
  from: Square;
  to: Square;
  moverColor: Color;
  evalBefore: PositionEvalResult;
  evalAfter: PositionEvalResult;
}): {
  classification: MoveClassification;
  evalLossCp: number;
  winProbLoss: number;
  isSacrifice: boolean;
  isOnlyMove: boolean;
} {
  const { fenBefore, fenAfter, san, from, to, moverColor, evalBefore, evalAfter } = params;
  const sign = moverColor === 'w' ? 1 : -1;

  // Check if the played move immediately delivered checkmate
  let deliveredCheckmate = false;
  try {
    const afterChess = new Chess(fenAfter);
    deliveredCheckmate = afterChess.isCheckmate();
  } catch {
    deliveredCheckmate = san.includes('#');
  }

  const playedUciPrefix = `${from}${to}`;
  const isExactBestMove = Boolean(
    evalBefore.bestMove &&
      (evalBefore.bestMove.san === san ||
        evalBefore.bestMove.uci === playedUciPrefix ||
        evalBefore.bestMove.uci.startsWith(playedUciPrefix))
  );

  // Perspective-adjusted evaluations
  const bestEvalMoverCp = evalBefore.evalCp * sign;
  const bestMateMover = evalBefore.mate !== undefined ? evalBefore.mate * sign : undefined;

  // When alphaBeta fallback evaluated all candidate moves at the exact same search depth,
  // use the apples-to-apples score for the played move to avoid horizon-depth artifacts.
  const sameDepthPlayed =
    evalBefore.source === 'alphabeta' ? evalBefore.moveScores?.[san] : undefined;

  const afterEvalMoverCp = deliveredCheckmate
    ? 10000
    : sameDepthPlayed
    ? sameDepthPlayed.scoreCp * sign
    : evalAfter.evalCp * sign;
  const afterMateMover = deliveredCheckmate
    ? 1
    : sameDepthPlayed
    ? sameDepthPlayed.mate !== undefined
      ? sameDepthPlayed.mate * sign
      : undefined
    : evalAfter.mate !== undefined
    ? evalAfter.mate * sign
    : undefined;

  const wpBefore = evalToWinProbability(bestEvalMoverCp, bestMateMover);
  const wpAfter = evalToWinProbability(afterEvalMoverCp, afterMateMover);

  // Eliminate minor search-horizon noise when the player played the engine's exact top move
  const rawEvalLossCp = Math.max(0, bestEvalMoverCp - afterEvalMoverCp);
  const rawWinProbLoss = Math.max(0, wpBefore - wpAfter);

  const evalLossCp = isExactBestMove || deliveredCheckmate ? 0 : rawEvalLossCp;
  const winProbLoss = isExactBestMove || deliveredCheckmate ? 0 : rawWinProbLoss;

  // Forced move (only 1 legal move)
  if (evalBefore.legalMoveCount <= 1) {
    return {
      classification: 'best',
      evalLossCp: 0,
      winProbLoss: 0,
      isSacrifice: false,
      isOnlyMove: false,
    };
  }

  // Gap between best move and 2nd-best move (from mover's perspective)
  let secondBestWpGap = 0;
  let secondBestCpGap = 0;
  let secondBestMates = false;

  if (evalBefore.secondBestMove) {
    const secondEvalMoverCp = evalBefore.secondBestMove.scoreCp * sign;
    const secondMateMover =
      evalBefore.secondBestMove.mate !== undefined
        ? evalBefore.secondBestMove.mate * sign
        : undefined;
    const wpSecond = evalToWinProbability(secondEvalMoverCp, secondMateMover);
    secondBestWpGap = Math.max(0, wpBefore - wpSecond);
    secondBestCpGap = Math.max(0, bestEvalMoverCp - secondEvalMoverCp);
    secondBestMates = secondMateMover !== undefined && secondMateMover > 0;
  }

  const isSacrifice = detectTacticalSacrifice(fenBefore, san, moverColor);
  const isUniqueMateFind =
    (deliveredCheckmate || (afterMateMover !== undefined && afterMateMover > 0)) &&
    !secondBestMates;
  const isOnlyMove =
    isUniqueMateFind || secondBestWpGap >= 11.0 || secondBestCpGap >= 120;

  // 1. Check for critical mate blunders / mistakes first
  const wasGettingMated = bestMateMover !== undefined && bestMateMover < 0;
  const isNowGettingMated = afterMateMover !== undefined && afterMateMover < 0;

  if (!wasGettingMated && isNowGettingMated) {
    return {
      classification: 'blunder',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  const hadForcedMate = bestMateMover !== undefined && bestMateMover > 0;
  const stillHasForcedMate = afterMateMover !== undefined && afterMateMover > 0;
  if (hadForcedMate && !stillHasForcedMate) {
    if (afterEvalMoverCp < -80) {
      return {
        classification: 'blunder',
        evalLossCp,
        winProbLoss,
        isSacrifice,
        isOnlyMove: false,
      };
    }
    if (afterEvalMoverCp < 180) {
      return {
        classification: 'mistake',
        evalLossCp,
        winProbLoss,
        isSacrifice,
        isOnlyMove: false,
      };
    }
    if (afterEvalMoverCp < 400) {
      return {
        classification: 'inaccuracy',
        evalLossCp,
        winProbLoss,
        isSacrifice,
        isOnlyMove: false,
      };
    }
    return {
      classification: 'good',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  // 2. Top-move / equal-to-best tier (Brilliant / Great / Best)
  const isTopMoveQuality =
    isExactBestMove || deliveredCheckmate || (winProbLoss <= 2.0 && evalLossCp <= 18);

  if (isTopMoveQuality) {
    // BRILLIANT (!!):
    // Genuine tactical sacrifice that maintains/improves a strong position,
    // is meaningfully better than alternatives, and is not trivially already +10 winning
    // (unless it sacrifices to deliver/force checkmate).
    const brilliantEvalFloor = wpAfter >= 42 || afterEvalMoverCp >= -40;
    const notAlreadyTrivial = wpBefore < 95 || isUniqueMateFind;
    const hasTacticalSeparation =
      isUniqueMateFind || secondBestWpGap >= 6.5 || secondBestCpGap >= 75;

    if (isSacrifice && brilliantEvalFloor && notAlreadyTrivial && hasTacticalSeparation) {
      return {
        classification: 'brilliant',
        evalLossCp,
        winProbLoss,
        isSacrifice: true,
        isOnlyMove,
      };
    }

    // GREAT (!/!):
    // Uniquely strong move where alternatives drop off substantially (only-move / critical find)
    // in a non-dead-lost and non-trivially-decided position.
    const greatEvalRange = wpAfter >= 35 && (wpBefore < 95 || isUniqueMateFind);
    if (isOnlyMove && greatEvalRange) {
      return {
        classification: 'great',
        evalLossCp,
        winProbLoss,
        isSacrifice,
        isOnlyMove: true,
      };
    }

    return {
      classification: 'best',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove,
    };
  }

  // 3. Sound / Good move
  // Also protect already-crushing positions (e.g. +8 -> +6.5) from harsh inaccuracy labels
  if (
    (winProbLoss <= 5.5 && evalLossCp <= 65) ||
    (wpBefore >= 92 && wpAfter >= 88)
  ) {
    return {
      classification: 'good',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  // 4. Inaccuracy (?!)
  if (winProbLoss <= 11.5 && evalLossCp <= 135) {
    return {
      classification: 'inaccuracy',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  // 5. Mistake (?)
  if (winProbLoss <= 21.0 && evalLossCp <= 280) {
    return {
      classification: 'mistake',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  // 6. Blunder (??)
  return {
    classification: 'blunder',
    evalLossCp,
    winProbLoss,
    isSacrifice,
    isOnlyMove: false,
  };
}

/**
 * Summarizes classifications strictly for human user moves.
 * Guarantees that sum(all 7 categories) === totalUserMoves and engine moves are excluded.
 */
export function summarizeUserClassifications(
  classifiedMoves: ClassifiedMoveResult[]
): MoveClassificationSummary {
  const counts: Record<MoveClassification, number> = {
    brilliant: 0,
    great: 0,
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  let totalUserMoves = 0;
  for (const move of classifiedMoves) {
    if (!move.isUserMove) continue;
    counts[move.classification] += 1;
    totalUserMoves += 1;
  }

  return { counts, totalUserMoves };
}

/**
 * Summarizes classifications strictly for a single colour ('w' or 'b').
 * Used by local two-player modes (Solo Chess) so Player 1 and Player 2 each get
 * independent, non-combined statistics from the exact same classified move list.
 */
export function summarizeClassificationsByColor(
  classifiedMoves: ClassifiedMoveResult[],
  color: Color
): MoveClassificationSummary {
  const counts: Record<MoveClassification, number> = {
    brilliant: 0,
    great: 0,
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  let totalUserMoves = 0;
  for (const move of classifiedMoves) {
    if (move.color !== color) continue;
    counts[move.classification] += 1;
    totalUserMoves += 1;
  }

  return { counts, totalUserMoves };
}

/**
 * Shared game/puzzle move analysis pipeline.
 * Reuses cached FEN evaluations across adjacent plies so a N-move game only runs N+1 evaluations.
 * Yields between moves so the UI stays responsive and reports progress.
 */
export async function analyzeMovesWithClassification(
  moves: MoveToClassifyInput[],
  options: {
    onProgress?: (completed: number, total: number) => void;
    signal?: AbortSignal;
    movetimeMs?: number;
    depth?: number;
    useWorker?: boolean;
  } = {}
): Promise<{
  moves: ClassifiedMoveResult[];
  summary: MoveClassificationSummary;
}> {
  const results: ClassifiedMoveResult[] = [];
  const total = moves.length;

  for (let i = 0; i < moves.length; i++) {
    if (options.signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    const item = moves[i];
    const evalBefore = await evaluatePositionTopMoves(item.fenBefore, {
      movetimeMs: options.movetimeMs,
      depth: options.depth,
      useWorker: options.useWorker,
    });

    if (options.signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    const evalAfter = await evaluatePositionTopMoves(item.fenAfter, {
      movetimeMs: options.movetimeMs,
      depth: options.depth,
      useWorker: options.useWorker,
    });

    const classified = classifyMoveFromEvaluations({
      fenBefore: item.fenBefore,
      fenAfter: item.fenAfter,
      san: item.san,
      from: item.from,
      to: item.to,
      moverColor: item.color,
      evalBefore,
      evalAfter,
    });

    results.push({
      ply: item.ply,
      moveNumber: item.moveNumber,
      color: item.color,
      san: item.san,
      from: item.from,
      to: item.to,
      fenBefore: item.fenBefore,
      fenAfter: item.fenAfter,
      isUserMove: item.isUserMove,
      classification: classified.classification,
      bestMoveSan: evalBefore.bestMove?.san ?? null,
      evalBeforeCp: evalBefore.evalCp,
      evalAfterCp: evalAfter.evalCp,
      evalBeforeLabel: evalBefore.evalLabel || formatEvalScore(evalBefore.evalCp, evalBefore.mate),
      evalAfterLabel: evalAfter.evalLabel || formatEvalScore(evalAfter.evalCp, evalAfter.mate),
      evalLossCp: classified.evalLossCp,
      winProbLoss: classified.winProbLoss,
      isSacrifice: classified.isSacrifice,
      isOnlyMove: classified.isOnlyMove,
    });

    options.onProgress?.(i + 1, total);

    // Yield to browser paint/event loop so UI remains responsive
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return {
    moves: results,
    summary: summarizeUserClassifications(results),
  };
}
