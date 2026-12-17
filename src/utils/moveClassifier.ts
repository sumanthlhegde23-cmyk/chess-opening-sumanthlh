import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import {
  ANALYSIS_MODE_PROFILES,
  AnalysisMode,
  EvaluatedCandidateMove,
  evaluatePositionTopMoves,
  formatEvalScore,
  PositionEvalResult,
} from './stockfishService';
import {
  describePieceMovement,
  isOpeningBookMove,
  MoveMovementDetails,
} from './openingBook';
import { buildCoachFeedback, CoachFeedback } from './coachFeedback';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'forced';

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
  squareHighlightClass: string;
  arrowColor: string;
}

/**
 * Configurable classification thresholds (centipawn loss & win-probability loss from mover's POV).
 * Tuned to match Chess.com-style analysis and avoid over-classifying ordinary moves as Best.
 */
export const CLASSIFICATION_THRESHOLDS = {
  bestMaxWinProbLoss: 0.8,
  bestMaxCpLoss: 8,
  excellentMaxWinProbLoss: 2.4,
  excellentMaxCpLoss: 25,
  goodMaxWinProbLoss: 5.5,
  goodMaxCpLoss: 60,
  inaccuracyMaxWinProbLoss: 10.5,
  inaccuracyMaxCpLoss: 120,
  mistakeMaxWinProbLoss: 19.5,
  mistakeMaxCpLoss: 250,
  greatMinSecondBestWpGap: 11.5,
  greatMinSecondBestCpGap: 125,
  brilliantMinSecondBestWpGap: 7.0,
  brilliantMinSecondBestCpGap: 80,
  maxBookPly: 20, // Opening book moves only apply in the opening phase
} as const;

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
];

export const ALL_CLASSIFICATION_KEYS: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
  'forced',
];

export const CLASSIFICATION_META: Record<MoveClassification, MoveClassificationMeta> = {
  brilliant: {
    key: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    summaryLabel: 'Brilliant Moves (!!)',
    badgeLabel: 'Brilliant (!!)',
    description: 'An exceptionally strong move involving a difficult tactical idea or sacrifice.',
    badgeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70',
    rowAccentClass: 'text-cyan-300',
    iconBgClass: 'bg-cyan-500 border-cyan-300 text-white',
    squareHighlightClass: 'bg-cyan-400/55 ring-4 ring-cyan-300 ring-inset',
    arrowColor: '#22d3ee',
  },
  great: {
    key: 'great',
    label: 'Great',
    symbol: '!',
    summaryLabel: 'Great Moves (!)',
    badgeLabel: 'Great (!)',
    description: 'An outstanding, critical move that finds a uniquely strong continuation.',
    badgeClass: 'bg-blue-700/30 text-blue-200 border-blue-500/70',
    rowAccentClass: 'text-blue-300',
    iconBgClass: 'bg-blue-700 border-blue-400 text-white',
    squareHighlightClass: 'bg-blue-700/55 ring-4 ring-blue-400 ring-inset',
    arrowColor: '#2563eb',
  },
  best: {
    key: 'best',
    label: 'Best',
    symbol: '★',
    summaryLabel: 'Best Moves',
    badgeLabel: 'Best Move',
    description: "The engine's top move or an equally strong continuation.",
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60',
    rowAccentClass: 'text-emerald-300',
    iconBgClass: 'bg-emerald-500 border-emerald-300 text-white',
    squareHighlightClass: 'bg-emerald-500/50 ring-4 ring-emerald-300 ring-inset',
    arrowColor: '#10b981',
  },
  excellent: {
    key: 'excellent',
    label: 'Excellent',
    symbol: '✓',
    summaryLabel: 'Excellent Moves',
    badgeLabel: 'Excellent',
    description: 'A very strong move nearly as accurate as the engine top choice.',
    badgeClass: 'bg-teal-500/20 text-teal-200 border-teal-400/55',
    rowAccentClass: 'text-teal-300',
    iconBgClass: 'bg-teal-500 border-teal-300 text-white',
    squareHighlightClass: 'bg-teal-500/45 ring-3 ring-teal-300 ring-inset',
    arrowColor: '#14b8a6',
  },
  good: {
    key: 'good',
    label: 'Good',
    symbol: '✓',
    summaryLabel: 'Good Moves',
    badgeLabel: 'Good Move',
    description: 'A sound move that maintains a reasonable position.',
    badgeClass: 'bg-lime-500/15 text-lime-200 border-lime-400/50',
    rowAccentClass: 'text-lime-300',
    iconBgClass: 'bg-green-600/90 border-green-400 text-white',
    squareHighlightClass: 'bg-lime-500/40 ring-3 ring-lime-300 ring-inset',
    arrowColor: '#84cc16',
  },
  book: {
    key: 'book',
    label: 'Book Move',
    symbol: 'Book',
    summaryLabel: 'Book Moves',
    badgeLabel: 'Book Move',
    description: 'An established opening-theory move recognized in the opening repertoire database.',
    badgeClass: 'bg-[#8b5a2b]/25 text-amber-200 border-[#a97142]/70',
    rowAccentClass: 'text-amber-300',
    iconBgClass: 'bg-[#8b5a2b] border-[#c4925e] text-amber-100',
    squareHighlightClass: 'bg-[#a97142]/50 ring-4 ring-[#d4a373] ring-inset',
    arrowColor: '#b07d4f',
  },
  inaccuracy: {
    key: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    summaryLabel: 'Inaccuracies (?!)',
    badgeLabel: 'Inaccuracy (?!)',
    description: 'A move that slightly worsens the position.',
    badgeClass: 'bg-yellow-500/20 text-yellow-200 border-yellow-400/60',
    rowAccentClass: 'text-yellow-300',
    iconBgClass: 'bg-yellow-500 border-yellow-300 text-zinc-950',
    squareHighlightClass: 'bg-yellow-400/50 ring-4 ring-yellow-300 ring-inset',
    arrowColor: '#eab308',
  },
  mistake: {
    key: 'mistake',
    label: 'Mistake',
    symbol: '?',
    summaryLabel: 'Mistakes (?)',
    badgeLabel: 'Mistake (?)',
    description: 'A move that significantly worsens the position.',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/70',
    rowAccentClass: 'text-orange-300',
    iconBgClass: 'bg-orange-500 border-orange-300 text-white',
    squareHighlightClass: 'bg-orange-500/50 ring-4 ring-orange-300 ring-inset',
    arrowColor: '#f97316',
  },
  blunder: {
    key: 'blunder',
    label: 'Blunder',
    symbol: '??',
    summaryLabel: 'Blunders (??)',
    badgeLabel: 'Blunder (??)',
    description: 'A serious error that substantially damages the position.',
    badgeClass: 'bg-red-600/25 text-red-200 border-red-500/70',
    rowAccentClass: 'text-red-300',
    iconBgClass: 'bg-red-600 border-red-400 text-white',
    squareHighlightClass: 'bg-red-600/55 ring-4 ring-red-400 ring-inset',
    arrowColor: '#ef4444',
  },
  forced: {
    key: 'forced',
    label: 'Forced',
    symbol: '→',
    summaryLabel: 'Forced Moves',
    badgeLabel: 'Forced Move',
    description: 'The only legal move available in the position.',
    badgeClass: 'bg-slate-500/20 text-slate-200 border-slate-400/50',
    rowAccentClass: 'text-slate-300',
    iconBgClass: 'bg-slate-600 border-slate-400 text-white',
    squareHighlightClass: 'bg-slate-400/40 ring-3 ring-slate-300 ring-inset',
    arrowColor: '#94a3b8',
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
  bestMoveFrom: Square | null;
  bestMoveTo: Square | null;
  bestMoveDetails: MoveMovementDetails | null;
  opponentBestReplySan: string | null;
  evalBeforeCp: number; // White's perspective
  evalAfterCp: number; // White's perspective
  evalBeforeLabel: string;
  evalAfterLabel: string;
  evalLossCp: number; // Mover's perspective (>= 0)
  winProbLoss: number; // Mover's perspective (0..100)
  isSacrifice: boolean;
  isOnlyMove: boolean;
  openingName?: string;
  movementDetails: MoveMovementDetails;
  coachFeedback: CoachFeedback;
  searchDepth?: number;
  bestLinePv?: string[];
  playedContinuationPv?: string[];
  topCandidates?: EvaluatedCandidateMove[];
  wasCriticalDeepSearch?: boolean;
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
 */
export function evalToWinProbability(evalMoverCp: number, mateMover?: number): number {
  if (mateMover !== undefined) {
    if (mateMover > 0) return 100;
    if (mateMover < 0) return 0;
    return evalMoverCp >= 0 ? 100 : 0;
  }
  const clamped = Math.max(-1200, Math.min(1200, evalMoverCp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Checks whether a move involves a genuine tactical sacrifice.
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

    if (movedVal >= 3) {
      const oppAttackers = before.attackers(move.to as Square, oppColor);
      if (oppAttackers.length > 0) {
        const ownDefenders = before.attackers(move.to as Square, moverColor);
        let cheapestAttackerVal = 99;
        for (const sq of oppAttackers) {
          const p = before.get(sq);
          if (p) {
            const v = p.type === 'k' ? 10 : MATERIAL_VALUES[p.type];
            if (v < cheapestAttackerVal) cheapestAttackerVal = v;
          }
        }

        if (ownDefenders.length === 0 && capturedVal < movedVal) {
          return true;
        }
        if (cheapestAttackerVal < movedVal && capturedVal < movedVal - 1) {
          return true;
        }
        if (capturedVal > 0 && movedVal >= capturedVal + 2) {
          return true;
        }
      }
    }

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
  isBookMove?: boolean;
}): {
  classification: MoveClassification;
  evalLossCp: number;
  winProbLoss: number;
  isSacrifice: boolean;
  isOnlyMove: boolean;
} {
  const {
    fenBefore,
    fenAfter,
    san,
    from,
    to,
    moverColor,
    evalBefore,
    evalAfter,
    isBookMove = false,
  } = params;
  const sign = moverColor === 'w' ? 1 : -1;

  // 0. Book Move (genuine opening repertoire move — separate from Best Move!)
  if (isBookMove) {
    return {
      classification: 'book',
      evalLossCp: 0,
      winProbLoss: 0,
      isSacrifice: false,
      isOnlyMove: false,
    };
  }

  // Forced move (only 1 legal move)
  if (evalBefore.legalMoveCount <= 1) {
    return {
      classification: 'forced',
      evalLossCp: 0,
      winProbLoss: 0,
      isSacrifice: false,
      isOnlyMove: false,
    };
  }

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

  // Gap between best move and 2nd-best move (from mover's perspective)
  let secondBestEvalMoverCp: number | undefined;
  let secondBestMateMover: number | undefined;
  let secondBestWpGap = 0;
  let secondBestCpGap = 0;
  let secondBestMates = false;

  const wpBefore = evalToWinProbability(bestEvalMoverCp, bestMateMover);

  if (evalBefore.secondBestMove) {
    secondBestEvalMoverCp = evalBefore.secondBestMove.scoreCp * sign;
    secondBestMateMover =
      evalBefore.secondBestMove.mate !== undefined
        ? evalBefore.secondBestMove.mate * sign
        : undefined;
    const wpSecond = evalToWinProbability(secondBestEvalMoverCp, secondBestMateMover);
    secondBestWpGap = Math.max(0, wpBefore - wpSecond);
    secondBestCpGap = Math.max(0, bestEvalMoverCp - secondBestEvalMoverCp);
    secondBestMates = secondBestMateMover !== undefined && secondBestMateMover > 0;
  }

  // Look up the played move directly in MultiPV candidates if Stockfish evaluated it at fenBefore
  const playedCandidate = evalBefore.candidates?.find(
    (c) => c.san === san || c.uci === playedUciPrefix || c.uci.startsWith(playedUciPrefix)
  );

  // When alphaBeta fallback evaluated all candidate moves at the exact same search depth,
  // use the apples-to-apples score for the played move.
  const sameDepthPlayed =
    evalBefore.source === 'alphabeta' ? evalBefore.moveScores?.[san] : undefined;

  const evalAfterMoverCpRaw = evalAfter.evalCp * sign;
  const evalAfterMateMoverRaw =
    evalAfter.mate !== undefined ? evalAfter.mate * sign : undefined;

  let afterEvalMoverCp: number;
  let afterMateMover: number | undefined;

  if (deliveredCheckmate) {
    afterEvalMoverCp = 10000;
    afterMateMover = 1;
  } else if (sameDepthPlayed) {
    afterEvalMoverCp = sameDepthPlayed.scoreCp * sign;
    afterMateMover =
      sameDepthPlayed.mate !== undefined ? sameDepthPlayed.mate * sign : undefined;
  } else if (playedCandidate && evalBefore.source === 'stockfish') {
    const candMoverCp = playedCandidate.scoreCp * sign;
    const candMateMover =
      playedCandidate.mate !== undefined ? playedCandidate.mate * sign : undefined;
    // If evalAfter was searched deeper than evalBefore (e.g. deep sacrifice verification),
    // trust the deeper evaluation; otherwise use the stronger of same-depth candidate & evalAfter
    // so a sound sacrifice is NEVER artificially penalized by a shallow horizon!
    if (evalAfter.depth > evalBefore.depth) {
      afterEvalMoverCp = evalAfterMoverCpRaw;
      afterMateMover = evalAfterMateMoverRaw;
    } else if (evalAfterMateMoverRaw !== undefined && evalAfterMateMoverRaw > 0) {
      afterEvalMoverCp = evalAfterMoverCpRaw;
      afterMateMover = evalAfterMateMoverRaw;
    } else {
      afterEvalMoverCp = Math.max(candMoverCp, evalAfterMoverCpRaw);
      afterMateMover = candMateMover ?? evalAfterMateMoverRaw;
    }
  } else {
    // CRITICAL FIX: Do NOT clamp afterEvalMoverCp down to secondBestEvalMoverCp!
    // Clamping destroyed deep sacrifices that weren't #1 at shallow fenBefore but proved
    // winning 1 ply deeper at fenAfter — turning Brilliant sacrifices into false Blunders!
    afterEvalMoverCp = evalAfterMoverCpRaw;
    afterMateMover = evalAfterMateMoverRaw;
  }

  const wpAfter = evalToWinProbability(afterEvalMoverCp, afterMateMover);

  const rawEvalLossCp = Math.max(0, bestEvalMoverCp - afterEvalMoverCp);
  const rawWinProbLoss = Math.max(0, wpBefore - wpAfter);

  const evalLossCp = isExactBestMove || deliveredCheckmate ? 0 : rawEvalLossCp;
  const winProbLoss = isExactBestMove || deliveredCheckmate ? 0 : rawWinProbLoss;

  const isSacrifice = detectTacticalSacrifice(fenBefore, san, moverColor);
  const isUniqueMateFind =
    (deliveredCheckmate || (afterMateMover !== undefined && afterMateMover > 0)) &&
    !secondBestMates;
  const isOnlyMove =
    isUniqueMateFind ||
    secondBestWpGap >= CLASSIFICATION_THRESHOLDS.greatMinSecondBestWpGap ||
    secondBestCpGap >= CLASSIFICATION_THRESHOLDS.greatMinSecondBestCpGap;

  // 1. Critical mate blunders / mistakes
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
      return { classification: 'blunder', evalLossCp, winProbLoss, isSacrifice, isOnlyMove: false };
    }
    if (afterEvalMoverCp < 180) {
      return { classification: 'mistake', evalLossCp, winProbLoss, isSacrifice, isOnlyMove: false };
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
    return { classification: 'good', evalLossCp, winProbLoss, isSacrifice, isOnlyMove: false };
  }

  // 2. Brilliant Move (!!) check — verified sound sacrifice (even if #2 within 30cp in complex tactics)
  // A sound sacrifice that holds equality/advantage or forces mate must NEVER be misclassified as a blunder.
  const brilliantSoundnessOk =
    isExactBestMove ||
    deliveredCheckmate ||
    (afterMateMover !== undefined && afterMateMover > 0) ||
    (evalLossCp <= 30 && winProbLoss <= 3.0);
  const brilliantEvalFloor =
    (afterMateMover !== undefined && afterMateMover > 0) ||
    wpAfter >= 44 ||
    afterEvalMoverCp >= -30;
  const isForcingMateSacrifice =
    isSacrifice &&
    afterMateMover !== undefined &&
    afterMateMover > 0 &&
    afterMateMover <= 4;
  const notAlreadyTrivial = wpBefore < 94 || isUniqueMateFind || isForcingMateSacrifice;
  const hasTacticalJustification =
    isUniqueMateFind ||
    isForcingMateSacrifice ||
    isExactBestMove ||
    secondBestWpGap >= CLASSIFICATION_THRESHOLDS.brilliantMinSecondBestWpGap ||
    secondBestCpGap >= CLASSIFICATION_THRESHOLDS.brilliantMinSecondBestCpGap ||
    afterEvalMoverCp >= 100;

  if (
    isSacrifice &&
    brilliantSoundnessOk &&
    brilliantEvalFloor &&
    notAlreadyTrivial &&
    hasTacticalJustification
  ) {
    return {
      classification: 'brilliant',
      evalLossCp,
      winProbLoss,
      isSacrifice: true,
      isOnlyMove,
    };
  }

  // 2b. Top-move tier (Great / Best)
  // Strict tolerance so ordinary moves that drop 10-50cp are classified as Excellent/Good, NOT Best!
  const isTopMoveQuality =
    isExactBestMove ||
    deliveredCheckmate ||
    (winProbLoss <= CLASSIFICATION_THRESHOLDS.bestMaxWinProbLoss &&
      evalLossCp <= CLASSIFICATION_THRESHOLDS.bestMaxCpLoss);

  if (isTopMoveQuality) {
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

  // 3a. Excellent move (very close to engine #1, tiny evaluation difference)
  if (
    winProbLoss <= CLASSIFICATION_THRESHOLDS.excellentMaxWinProbLoss &&
    evalLossCp <= CLASSIFICATION_THRESHOLDS.excellentMaxCpLoss
  ) {
    return {
      classification: 'excellent',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  // 3b. Good move (reasonable move that is not the engine's #1 choice)
  if (
    (winProbLoss <= CLASSIFICATION_THRESHOLDS.goodMaxWinProbLoss &&
      evalLossCp <= CLASSIFICATION_THRESHOLDS.goodMaxCpLoss) ||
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
  if (
    winProbLoss <= CLASSIFICATION_THRESHOLDS.inaccuracyMaxWinProbLoss &&
    evalLossCp <= CLASSIFICATION_THRESHOLDS.inaccuracyMaxCpLoss
  ) {
    return {
      classification: 'inaccuracy',
      evalLossCp,
      winProbLoss,
      isSacrifice,
      isOnlyMove: false,
    };
  }

  // 5. Mistake (?)
  if (
    winProbLoss <= CLASSIFICATION_THRESHOLDS.mistakeMaxWinProbLoss &&
    evalLossCp <= CLASSIFICATION_THRESHOLDS.mistakeMaxCpLoss
  ) {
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

function createEmptyCounts(): Record<MoveClassification, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    forced: 0,
  };
}

/**
 * Summarizes classifications strictly for human user moves.
 * Book Moves remain completely separate from Best Moves and no move is ever double-counted.
 */
export function summarizeUserClassifications(
  classifiedMoves: ClassifiedMoveResult[]
): MoveClassificationSummary {
  const counts = createEmptyCounts();
  let totalUserMoves = 0;

  for (const move of classifiedMoves) {
    if (!move.isUserMove) continue;
    counts[move.classification] += 1;
    totalUserMoves += 1;
  }

  return { counts, totalUserMoves };
}

/**
 * Summarizes classifications strictly for a single colour ('w' or 'b') — used in Solo Chess.
 */
export function summarizeClassificationsByColor(
  classifiedMoves: ClassifiedMoveResult[],
  color: Color
): MoveClassificationSummary {
  const counts = createEmptyCounts();
  let totalUserMoves = 0;

  for (const move of classifiedMoves) {
    if (move.color !== color) continue;
    counts[move.classification] += 1;
    totalUserMoves += 1;
  }

  return { counts, totalUserMoves };
}

/**
 * Shared game/puzzle move analysis pipeline with genuine opening-book detection,
 * piece movement metadata, MultiPV 3-5 engine evaluation, and two-stage deep
 * verification for critical positions & tactical sacrifices.
 */
export async function analyzeMovesWithClassification(
  moves: MoveToClassifyInput[],
  options: {
    onProgress?: (completed: number, total: number, currentDepth?: number) => void;
    signal?: AbortSignal;
    analysisMode?: AnalysisMode;
    movetimeMs?: number;
    depth?: number;
    multiPv?: number;
    useWorker?: boolean;
    enableBookMoves?: boolean;
  } = {}
): Promise<{
  moves: ClassifiedMoveResult[];
  summary: MoveClassificationSummary;
}> {
  const results: ClassifiedMoveResult[] = [];
  const total = moves.length;
  const bookEnabled = options.enableBookMoves !== false;
  let leftOpeningBook = false;

  const profile = ANALYSIS_MODE_PROFILES[options.analysisMode ?? 'quick'];
  const baseDepth = options.depth ?? profile.targetDepth;
  const baseMovetimeMs = options.movetimeMs ?? profile.movetimeMs;
  const baseMultiPv = options.multiPv ?? profile.multiPv;

  for (let i = 0; i < moves.length; i++) {
    if (options.signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    const item = moves[i];
    const movementDetails = describePieceMovement(item.fenBefore, item.san, item.from, item.to);

    // Check genuine opening book (supports variations & transpositions; stops once out of book)
    let isBook = false;
    let openingName: string | undefined;
    if (bookEnabled && item.ply <= CLASSIFICATION_THRESHOLDS.maxBookPly) {
      const lookup = isOpeningBookMove(item.fenBefore, item.san, item.fenAfter);
      if (lookup.isBook && !leftOpeningBook) {
        isBook = true;
        openingName = lookup.openingName;
      } else if (lookup.isBook && leftOpeningBook && item.ply <= 12) {
        // Genuine early opening transposition back into known book theory
        isBook = true;
        openingName = lookup.openingName;
        leftOpeningBook = false;
      } else {
        leftOpeningBook = true;
      }
    }

    let evalBefore = await evaluatePositionTopMoves(item.fenBefore, {
      movetimeMs: baseMovetimeMs,
      depth: baseDepth,
      multiPv: baseMultiPv,
      useWorker: options.useWorker,
    });

    if (options.signal?.aborted) {
      throw new Error('Analysis cancelled');
    }

    let evalAfter = await evaluatePositionTopMoves(item.fenAfter, {
      movetimeMs: baseMovetimeMs,
      depth: baseDepth,
      multiPv: baseMultiPv,
      useWorker: options.useWorker,
    });

    let classified = classifyMoveFromEvaluations({
      fenBefore: item.fenBefore,
      fenAfter: item.fenAfter,
      san: item.san,
      from: item.from,
      to: item.to,
      moverColor: item.color,
      evalBefore,
      evalAfter,
      isBookMove: isBook,
    });

    // TWO-STAGE CRITICAL / SACRIFICE DEEP VERIFICATION:
    // Whenever a move involves a tactical sacrifice OR a major eval drop (mistake/blunder),
    // re-search both positions deeper so deep sacrifices are never misclassified as blunders
    // due to shallow search horizon!
    let wasCriticalDeepSearch = false;
    const isCriticalPosition =
      !isBook &&
      evalBefore.source === 'stockfish' &&
      (classified.isSacrifice ||
        classified.classification === 'blunder' ||
        classified.classification === 'mistake' ||
        classified.evalLossCp >= 110);

    if (isCriticalPosition && !options.signal?.aborted) {
      wasCriticalDeepSearch = true;
      evalBefore = await evaluatePositionTopMoves(item.fenBefore, {
        movetimeMs: profile.criticalMovetimeMs,
        depth: profile.criticalDepth,
        multiPv: Math.min(5, Math.max(baseMultiPv, 4)),
        useWorker: options.useWorker,
        forceRefresh: true,
      });

      if (options.signal?.aborted) {
        throw new Error('Analysis cancelled');
      }

      evalAfter = await evaluatePositionTopMoves(item.fenAfter, {
        movetimeMs: profile.criticalMovetimeMs,
        depth: profile.criticalDepth,
        multiPv: Math.min(5, Math.max(baseMultiPv, 4)),
        useWorker: options.useWorker,
        forceRefresh: true,
      });

      classified = classifyMoveFromEvaluations({
        fenBefore: item.fenBefore,
        fenAfter: item.fenAfter,
        san: item.san,
        from: item.from,
        to: item.to,
        moverColor: item.color,
        evalBefore,
        evalAfter,
        isBookMove: isBook,
      });
    }

    // Resolve engine's recommended best move strictly from the original position (fenBefore)
    let bestMoveSan: string | null = evalBefore.bestMove?.san ?? null;
    let bestMoveFrom: Square | null = null;
    let bestMoveTo: Square | null = null;
    let bestMoveDetails: MoveMovementDetails | null = null;

    if (bestMoveSan) {
      try {
        const beforeChess = new Chess(item.fenBefore);
        const appliedBest = beforeChess.move(bestMoveSan);
        if (appliedBest) {
          bestMoveSan = appliedBest.san;
          bestMoveFrom = appliedBest.from as Square;
          bestMoveTo = appliedBest.to as Square;
          bestMoveDetails = describePieceMovement(
            item.fenBefore,
            appliedBest.san,
            bestMoveFrom,
            bestMoveTo
          );
        } else {
          bestMoveSan = null;
        }
      } catch {
        bestMoveSan = null;
      }
    }

    const opponentBestReplySan = evalAfter.bestMove?.san ?? null;

    const coachFeedback = buildCoachFeedback({
      fenBefore: item.fenBefore,
      fenAfter: item.fenAfter,
      moverColor: item.color,
      playedSan: item.san,
      playedDetails: movementDetails,
      classification: classified.classification,
      bestMoveSan,
      bestMoveFrom,
      bestMoveTo,
      bestMoveDetails,
      opponentBestReplySan,
      evalBeforeCp: evalBefore.evalCp,
      evalAfterCp: evalAfter.evalCp,
      evalAfterMate: evalAfter.mate,
      evalLossCp: classified.evalLossCp,
      isSacrifice: classified.isSacrifice,
      isOnlyMove: classified.isOnlyMove,
      openingName,
    });

    const achievedDepth = Math.max(evalBefore.depth || 0, evalAfter.depth || 0);

    results.push({
      ply: item.ply,
      moveNumber: item.moveNumber,
      color: item.color,
      san: item.san,
      from: movementDetails.from,
      to: movementDetails.to,
      fenBefore: item.fenBefore,
      fenAfter: item.fenAfter,
      isUserMove: item.isUserMove,
      classification: classified.classification,
      bestMoveSan,
      bestMoveFrom,
      bestMoveTo,
      bestMoveDetails,
      opponentBestReplySan,
      evalBeforeCp: evalBefore.evalCp,
      evalAfterCp: evalAfter.evalCp,
      evalBeforeLabel: evalBefore.evalLabel || formatEvalScore(evalBefore.evalCp, evalBefore.mate),
      evalAfterLabel: evalAfter.evalLabel || formatEvalScore(evalAfter.evalCp, evalAfter.mate),
      evalLossCp: classified.evalLossCp,
      winProbLoss: classified.winProbLoss,
      isSacrifice: classified.isSacrifice,
      isOnlyMove: classified.isOnlyMove,
      openingName,
      movementDetails,
      coachFeedback,
      searchDepth: achievedDepth,
      bestLinePv: evalBefore.bestMove?.pvSan,
      playedContinuationPv: evalAfter.bestMove?.pvSan,
      topCandidates: evalBefore.candidates,
      wasCriticalDeepSearch,
    });

    options.onProgress?.(i + 1, total, achievedDepth);

    // Yield to browser paint/event loop so UI remains responsive
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  return {
    moves: results,
    summary: summarizeUserClassifications(results),
  };
}
