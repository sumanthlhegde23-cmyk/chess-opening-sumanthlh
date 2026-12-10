import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import type { MoveClassification } from './moveClassifier';
import { describePieceMovement, MoveMovementDetails } from './openingBook';

export interface CoachFeedback {
  showBestMoveSuggestion: boolean;
  showBestMoveArrow: boolean;
  playedSectionTitle: string;
  playedExplanation: string;
  bestMoveSectionTitle?: string;
  bestMoveHeadline?: string;
  bestMoveExplanation?: string;
  whatHappensIfBest?: string;
  whatYouAllowed?: string;
  punishmentNote?: string;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const CENTER_SQUARES = new Set(['e4', 'd4', 'e5', 'd5', 'c4', 'c5', 'f4', 'f5']);

/**
 * Inspects the actual board after the played move to identify any undefended/hanging piece
 * or mating threat supported by chess.js rules.
 */
function findHangingPieceAfterMove(fenAfter: string, moverColor: Color): string | null {
  try {
    const chess = new Chess(fenAfter);
    const oppColor: Color = moverColor === 'w' ? 'b' : 'w';
    let worstPiece: { name: string; square: Square; value: number } | null = null;
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

    for (let r = 1; r <= 8; r++) {
      for (const f of files) {
        const sq = `${f}${r}` as Square;
        const piece = chess.get(sq);
        if (!piece || piece.color !== moverColor || piece.type === 'k') continue;

        const oppAttackers = chess.attackers(sq, oppColor);
        if (oppAttackers.length === 0) continue;

        const ownDefenders = chess.attackers(sq, moverColor);
        const pieceVal = PIECE_VALUES[piece.type];

        // Undefended piece or attacked by a cheaper opponent piece
        let cheapestAttacker = 99;
        for (const attSq of oppAttackers) {
          const att = chess.get(attSq);
          if (att && PIECE_VALUES[att.type] < cheapestAttacker) {
            cheapestAttacker = PIECE_VALUES[att.type];
          }
        }

        if (ownDefenders.length === 0 || cheapestAttacker < pieceVal) {
          if (!worstPiece || pieceVal > worstPiece.value) {
            worstPiece = { name: PIECE_NAMES[piece.type], square: sq, value: pieceVal };
          }
        }
      }
    }

    return worstPiece ? `leaves the ${worstPiece.name} on ${worstPiece.square} vulnerable` : null;
  } catch {
    return null;
  }
}

/**
 * Describes the concrete chess purpose of a legal move on `fenBefore` (castling, capture,
 * check/mate, promotion, central control, piece development, or coordination).
 */
function describeConcreteMovePurpose(fenBefore: string, san: string): string {
  try {
    const chess = new Chess(fenBefore);
    const move = chess.move(san);
    if (!move) return 'improves piece coordination';

    const pieceName = PIECE_NAMES[move.piece] || 'piece';

    if (chess.isCheckmate()) {
      return `delivers immediate checkmate with ${move.san}`;
    }
    if (move.flags.includes('k') || move.flags.includes('q')) {
      return 'secures king safety by castling and brings the rook into active play';
    }
    if (move.promotion) {
      const promoName = PIECE_NAMES[move.promotion as PieceSymbol] || 'queen';
      return `promotes the pawn on ${move.to} to a ${promoName}, gaining decisive material`;
    }
    if (move.captured) {
      const capName = PIECE_NAMES[move.captured] || 'piece';
      return move.san.includes('+')
        ? `captures the ${capName} on ${move.to} with check, seizing material and tempo`
        : `captures the ${capName} on ${move.to}, winning material or eliminating a key defender`;
    }
    if (move.san.includes('+')) {
      return `gives check with the ${pieceName} on ${move.to}, seizing the initiative and forcing a response`;
    }
    if (move.piece === 'p' && CENTER_SQUARES.has(move.to)) {
      return `claims central space on ${move.to} and opens lines for piece development`;
    }
    if (move.piece === 'n' || move.piece === 'b') {
      return `activates the ${pieceName} to ${move.to}, improving piece coordination and board control`;
    }
    if (move.piece === 'r') {
      return `places the rook on ${move.to} to contest key files and support active play`;
    }
    if (move.piece === 'q') {
      return `repositions the queen to ${move.to} to exert pressure across key lines`;
    }
    return `repositions the ${pieceName} to ${move.to} to maintain a solid structure`;
  } catch {
    return 'maintains piece coordination';
  }
}

export function buildCoachFeedback(params: {
  fenBefore: string;
  fenAfter: string;
  moverColor: Color;
  playedSan: string;
  playedDetails: MoveMovementDetails;
  classification: MoveClassification;
  bestMoveSan: string | null;
  bestMoveFrom: Square | null;
  bestMoveTo: Square | null;
  bestMoveDetails: MoveMovementDetails | null;
  opponentBestReplySan: string | null;
  evalBeforeCp: number;
  evalAfterCp: number;
  evalAfterMate?: number;
  evalLossCp: number;
  isSacrifice: boolean;
  isOnlyMove: boolean;
  openingName?: string;
}): CoachFeedback {
  const {
    fenBefore,
    fenAfter,
    moverColor,
    playedSan,
    playedDetails,
    classification,
    bestMoveSan,
    bestMoveFrom,
    bestMoveTo,
    bestMoveDetails,
    opponentBestReplySan,
    evalAfterMate,
    evalLossCp,
    isSacrifice,
    isOnlyMove,
    openingName,
  } = params;

  const playedPurpose = describeConcreteMovePurpose(fenBefore, playedSan);
  const lossPawns = (evalLossCp / 100).toFixed(2);
  const hasDistinctBestMove = Boolean(
    bestMoveSan &&
      bestMoveFrom &&
      bestMoveTo &&
      bestMoveSan !== playedSan &&
      !(bestMoveFrom === playedDetails.from && bestMoveTo === playedDetails.to)
  );

  const bestMovePurpose =
    hasDistinctBestMove && bestMoveSan
      ? describeConcreteMovePurpose(fenBefore, bestMoveSan)
      : '';

  const bestMoveHeadline =
    hasDistinctBestMove && bestMoveSan && bestMoveDetails
      ? `${bestMoveSan} (${bestMoveDetails.pieceName} ${bestMoveDetails.from} → ${bestMoveDetails.to})`
      : bestMoveSan || undefined;

  // 1. BRILLIANT MOVE — Explain brilliance only, NO alternative suggestion or arrow
  if (classification === 'brilliant') {
    const ideaNote = isSacrifice
      ? `This exceptional tactical sacrifice (${playedSan}) ${playedPurpose}, leaving material en prise for a powerful, engine-verified tactical continuation.`
      : `An extraordinary find! ${playedSan} ${playedPurpose} and unlocks a winning tactical idea that outclasses every alternative.`;
    return {
      showBestMoveSuggestion: false,
      showBestMoveArrow: false,
      playedSectionTitle: 'BRILLIANT MOVE (!!)',
      playedExplanation: ideaNote,
    };
  }

  // 2. GREAT MOVE — Explain strength only, NO alternative suggestion or arrow
  if (classification === 'great') {
    const reason = isOnlyMove
      ? `${playedSan} is a critical, uniquely strong move that ${playedPurpose}. Any other continuation would have surrendered a major advantage.`
      : `Strong find! ${playedSan} ${playedPurpose} and creates clear pressure on the position.`;
    return {
      showBestMoveSuggestion: false,
      showBestMoveArrow: false,
      playedSectionTitle: 'GREAT MOVE (!)',
      playedExplanation: reason,
    };
  }

  // 3. BEST MOVE — Concise confirmation, NO alternative suggestion, NO arrow
  if (classification === 'best') {
    return {
      showBestMoveSuggestion: false,
      showBestMoveArrow: false,
      playedSectionTitle: 'BEST MOVE',
      playedExplanation: `${playedSan} is the engine's strongest move in this position.`,
    };
  }

  // 4. BOOK MOVE — Opening theory confirmation, NO alternative suggestion, NO arrow
  if (classification === 'book') {
    return {
      showBestMoveSuggestion: false,
      showBestMoveArrow: false,
      playedSectionTitle: 'BOOK MOVE',
      playedExplanation: openingName
        ? `${playedSan} is an established opening-theory move in ${openingName}.`
        : `${playedSan} is a recognized theoretical opening book move.`,
    };
  }

  // 5. FORCED MOVE — Only legal move, NO alternative suggestion, NO arrow
  if (classification === 'forced') {
    return {
      showBestMoveSuggestion: false,
      showBestMoveArrow: false,
      playedSectionTitle: 'FORCED MOVE',
      playedExplanation: `${playedSan} was the only legal move available in this position.`,
    };
  }

  // 5b. EXCELLENT MOVE — Strong move very close to #1, optional concise note
  if (classification === 'excellent') {
    return {
      showBestMoveSuggestion: hasDistinctBestMove,
      showBestMoveArrow: hasDistinctBestMove,
      playedSectionTitle: 'YOUR MOVE — EXCELLENT',
      playedExplanation: `${playedSan} is an excellent move that ${playedPurpose} and stays almost completely equal to the engine's top choice.`,
      bestMoveSectionTitle: hasDistinctBestMove ? 'BEST MOVE — ENGINE SUGGESTION' : undefined,
      bestMoveHeadline: hasDistinctBestMove ? bestMoveHeadline : undefined,
      bestMoveExplanation: hasDistinctBestMove
        ? `The engine slightly edges ${bestMoveSan}, which ${bestMovePurpose}.`
        : undefined,
    };
  }

  // 6. GOOD MOVE — Two explanations (why played move is good + why best move is stronger + arrow)
  if (classification === 'good') {
    return {
      showBestMoveSuggestion: hasDistinctBestMove,
      showBestMoveArrow: hasDistinctBestMove,
      playedSectionTitle: 'YOUR MOVE — GOOD',
      playedExplanation: `${playedSan} is a sound, playable choice that ${playedPurpose} and keeps your position solid.`,
      bestMoveSectionTitle: hasDistinctBestMove ? 'BEST MOVE — ENGINE SUGGESTION' : undefined,
      bestMoveHeadline: hasDistinctBestMove ? bestMoveHeadline : undefined,
      bestMoveExplanation: hasDistinctBestMove
        ? `The engine slightly prefers ${bestMoveSan}, which ${bestMovePurpose} and gains roughly +${lossPawns} more advantage.`
        : undefined,
    };
  }

  // 7. INACCURACY — Two explanations + 7-point tutor fields
  if (classification === 'inaccuracy') {
    const allowedText = opponentBestReplySan
      ? `Your opponent gains an active response with ${opponentBestReplySan}, taking over initiative.`
      : `Your opponent gains extra breathing room and a slightly more comfortable position.`;
    return {
      showBestMoveSuggestion: hasDistinctBestMove,
      showBestMoveArrow: hasDistinctBestMove,
      playedSectionTitle: 'YOUR MOVE — INACCURACY (?!)',
      playedExplanation: `You played ${playedSan}, which slightly weakens your position (about -${lossPawns} eval) and misses a more accurate continuation.`,
      bestMoveSectionTitle: hasDistinctBestMove ? 'BEST MOVE — ENGINE SUGGESTION' : undefined,
      bestMoveHeadline: hasDistinctBestMove ? bestMoveHeadline : undefined,
      bestMoveExplanation: hasDistinctBestMove
        ? `${bestMoveSan} was stronger because it ${bestMovePurpose}.`
        : undefined,
      whatHappensIfBest: hasDistinctBestMove
        ? `Playing ${bestMoveSan} preserves roughly +${lossPawns} better evaluation and keeps your pieces more harmoniously placed.`
        : undefined,
      whatYouAllowed: allowedText,
    };
  }

  // 8. MISTAKE — Two explanations + 7-point tutor fields
  if (classification === 'mistake') {
    const hangingNote = findHangingPieceAfterMove(fenAfter, moverColor);
    const flawDetail = hangingNote
      ? ` It ${hangingNote}.`
      : ` It concedes roughly -${lossPawns} in evaluation and hands over initiative.`;
    const punishment = opponentBestReplySan
      ? `Your opponent can exploit this with ${opponentBestReplySan}.`
      : `Your opponent gains a clear tactical or positional advantage.`;

    return {
      showBestMoveSuggestion: hasDistinctBestMove,
      showBestMoveArrow: hasDistinctBestMove,
      playedSectionTitle: 'YOUR MOVE — MISTAKE (?)',
      playedExplanation: `You played ${playedSan}, which significantly worsens the position.${flawDetail}`,
      punishmentNote: punishment,
      whatYouAllowed: punishment,
      bestMoveSectionTitle: hasDistinctBestMove ? 'BEST MOVE — ENGINE SUGGESTION' : undefined,
      bestMoveHeadline: hasDistinctBestMove ? bestMoveHeadline : undefined,
      bestMoveExplanation: hasDistinctBestMove
        ? `Playing ${bestMoveSan} instead ${bestMovePurpose} and avoids giving the opponent counterplay.`
        : undefined,
      whatHappensIfBest: hasDistinctBestMove
        ? `With ${bestMoveSan}, you avoid the -${lossPawns} evaluation drop and maintain a solid, fighting position.`
        : undefined,
    };
  }

  // 9. BLUNDER — Detailed error + concrete punishment + 7-point tutor fields
  const sign = moverColor === 'w' ? 1 : -1;
  const allowsForcedMate = evalAfterMate !== undefined && evalAfterMate * sign < 0;
  const hangingNote = findHangingPieceAfterMove(fenAfter, moverColor);

  let blunderDetail = '';
  if (allowsForcedMate) {
    blunderDetail = `This allows a forced checkmate sequence against your king.`;
  } else if (hangingNote) {
    blunderDetail = `This critical oversight ${hangingNote} (evaluation drop of -${lossPawns}).`;
  } else {
    blunderDetail = `This serious error drops approximately -${lossPawns} in evaluation and severely damages your position.`;
  }

  let punishmentNote: string | undefined;
  if (opponentBestReplySan) {
    const replyDetails = describePieceMovement(fenAfter, opponentBestReplySan);
    punishmentNote = allowsForcedMate
      ? `Opponent punishes immediately with ${opponentBestReplySan} (${replyDetails.pieceName} ${replyDetails.from} → ${replyDetails.to}), initiating a forced mate.`
      : `Opponent can punish with ${opponentBestReplySan} (${replyDetails.pieceName} ${replyDetails.from} → ${replyDetails.to}).`;
  }

  return {
    showBestMoveSuggestion: hasDistinctBestMove,
    showBestMoveArrow: hasDistinctBestMove,
    playedSectionTitle: 'YOUR MOVE — BLUNDER (??)',
    playedExplanation: `You played ${playedSan}, which is a major blunder. ${blunderDetail}`,
    punishmentNote,
    whatYouAllowed:
      punishmentNote || 'Your opponent gains a decisive winning advantage immediately.',
    bestMoveSectionTitle: hasDistinctBestMove ? 'BEST MOVE — ENGINE SUGGESTION' : undefined,
    bestMoveHeadline: hasDistinctBestMove ? bestMoveHeadline : undefined,
    bestMoveExplanation: hasDistinctBestMove
      ? `${bestMoveSan} was the correct move in this position — it ${bestMovePurpose} and prevents the tactical collapse.`
      : undefined,
    whatHappensIfBest: hasDistinctBestMove
      ? `If you play ${bestMoveSan}, you neutralize the opponent's threat and save roughly ${lossPawns} points of evaluation.`
      : undefined,
  };
}
