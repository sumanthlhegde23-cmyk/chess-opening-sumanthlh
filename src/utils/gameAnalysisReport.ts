import { Chess, Color } from 'chess.js';
import {
  ClassifiedMoveResult,
  MoveClassificationSummary,
  summarizeClassificationsByColor,
} from './moveClassifier';
import { ParsedPgnGame } from './pgnParser';

export interface CriticalTurningPoint {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  classification: ClassifiedMoveResult['classification'];
  evalBeforeLabel: string;
  evalAfterLabel: string;
  evalSwingCp: number;
  bestMoveSan: string | null;
  note: string;
}

export interface FullGameReviewSections {
  openingPerformance: string;
  middlegameStrategy: string;
  tacticalOpportunities: string;
  missedCombinations: string;
  positionalMistakes: string;
  endgameTechnique: string;
  decisiveMoments: string;
}

export interface FullGameAnalysisReport {
  whiteName: string;
  blackName: string;
  result: string;
  winnerLabel: string;
  openingName: string;
  totalPlies: number;
  totalFullMoves: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteSummary: MoveClassificationSummary;
  blackSummary: MoveClassificationSummary;
  turningPoints: CriticalTurningPoint[];
  review: FullGameReviewSections;
  moves: ClassifiedMoveResult[];
}

/**
 * Computes Chess.com/Lichess-inspired accuracy percentage (0..100) for one side
 * from per-move expected win-probability loss.
 */
export function calculateAccuracyPercentage(
  moves: ClassifiedMoveResult[],
  color: Color
): number {
  const sideMoves = moves.filter((m) => m.color === color);
  if (sideMoves.length === 0) return 0;

  const perMoveScores = sideMoves.map((m) => {
    if (m.classification === 'book' || m.classification === 'forced') return 100;
    const loss = Math.max(0, m.winProbLoss);
    const acc = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
    return Math.max(0, Math.min(100, acc));
  });

  const avg = perMoveScores.reduce((sum, v) => sum + v, 0) / perMoveScores.length;
  return Number(avg.toFixed(1));
}

function countPiecesOnBoard(fen: string): number {
  try {
    const chess = new Chess(fen);
    return chess
      .board()
      .flat()
      .filter((p) => p && p.type !== 'k' && p.type !== 'p').length;
  } catch {
    return 14;
  }
}

export function buildFullGameAnalysisReport(
  parsedGame: ParsedPgnGame,
  classifiedMoves: ClassifiedMoveResult[]
): FullGameAnalysisReport {
  const whiteName = parsedGame.headers.White || 'White';
  const blackName = parsedGame.headers.Black || 'Black';
  const result = parsedGame.result || parsedGame.headers.Result || '*';

  const winnerLabel =
    result === '1-0'
      ? `${whiteName} (White) Won`
      : result === '0-1'
      ? `${blackName} (Black) Won`
      : result === '1/2-1/2'
      ? 'Draw (½-½)'
      : 'Unfinished / Ongoing';

  // Opening identification: last recognized Book Move opening name, else header Opening/ECO
  const lastBookMove = [...classifiedMoves].reverse().find((m) => m.openingName);
  const openingName =
    lastBookMove?.openingName ||
    parsedGame.headers.Opening ||
    (parsedGame.headers.ECO ? `ECO ${parsedGame.headers.ECO}` : 'Unclassified Opening');

  const whiteSummary = summarizeClassificationsByColor(classifiedMoves, 'w');
  const blackSummary = summarizeClassificationsByColor(classifiedMoves, 'b');
  const whiteAccuracy = calculateAccuracyPercentage(classifiedMoves, 'w');
  const blackAccuracy = calculateAccuracyPercentage(classifiedMoves, 'b');

  // Identify up to 5 critical turning points (largest evaluation swings / blunders / brilliant / great moves)
  const turningPoints: CriticalTurningPoint[] = classifiedMoves
    .map((m) => {
      const swing = Math.abs(m.evalAfterCp - m.evalBeforeCp);
      const isHighlight =
        m.classification === 'blunder' ||
        m.classification === 'mistake' ||
        m.classification === 'brilliant' ||
        m.classification === 'great' ||
        swing >= 150;
      return { m, swing, isHighlight };
    })
    .filter((item) => item.isHighlight)
    .sort((a, b) => b.swing - a.swing || b.m.winProbLoss - a.m.winProbLoss)
    .slice(0, 5)
    .sort((a, b) => a.m.ply - b.m.ply)
    .map(({ m, swing }) => ({
      ply: m.ply,
      moveNumber: m.moveNumber,
      color: m.color,
      san: m.san,
      classification: m.classification,
      evalBeforeLabel: m.evalBeforeLabel,
      evalAfterLabel: m.evalAfterLabel,
      evalSwingCp: swing,
      bestMoveSan: m.bestMoveSan,
      note: m.coachFeedback.playedExplanation,
    }));

  // Phase splits based on move number and remaining non-pawn pieces
  const openingMoves = classifiedMoves.filter((m) => m.ply <= 20);
  const endgameStartIdx = classifiedMoves.findIndex((m) => countPiecesOnBoard(m.fenAfter) <= 6);
  const middlegameMoves =
    endgameStartIdx >= 0
      ? classifiedMoves.slice(Math.min(20, endgameStartIdx), endgameStartIdx)
      : classifiedMoves.slice(20);
  const endgameMoves = endgameStartIdx >= 0 ? classifiedMoves.slice(endgameStartIdx) : [];

  const bookCount = whiteSummary.counts.book + blackSummary.counts.book;
  const openingErrors = openingMoves.filter(
    (m) => m.classification === 'mistake' || m.classification === 'blunder'
  );
  const openingPerformance =
    bookCount > 0
      ? `The game followed ${openingName} for ${bookCount} book half-move${bookCount === 1 ? '' : 's'}. ${
          openingErrors.length === 0
            ? 'Both sides navigated the opening without major tactical errors.'
            : `Early trouble appeared on ${openingErrors
                .slice(0, 2)
                .map((m) => `${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san} (${m.classification})`)
                .join(', ')}.`
        }`
      : `The players left standard opening book early (${openingName}). ${
          openingErrors.length === 0
            ? 'Both sides maintained balanced development in the opening phase.'
            : `Opening inaccuracies/errors occurred at ${openingErrors
                .slice(0, 2)
                .map((m) => `${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san}`)
                .join(', ')}.`
        }`;

  const midErrors = middlegameMoves.filter(
    (m) => m.classification === 'mistake' || m.classification === 'blunder'
  );
  const middlegameStrategy =
    middlegameMoves.length === 0
      ? 'The game concluded before a full middlegame phase developed.'
      : midErrors.length === 0
      ? `Both sides contested the ${middlegameMoves.length}-ply middlegame solidly with controlled piece coordination and no major blunders.`
      : `The middlegame saw sharp imbalances with ${midErrors.length} significant error${midErrors.length === 1 ? '' : 's'} (notably ${midErrors
          .slice(0, 2)
          .map((m) => `${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san}`)
          .join(', ')}).`;

  const brilliantOrGreat = classifiedMoves.filter(
    (m) => m.classification === 'brilliant' || m.classification === 'great'
  );
  const tacticalOpportunities =
    brilliantOrGreat.length > 0
      ? `Standout tactical finds: ${brilliantOrGreat
          .slice(0, 4)
          .map((m) => `${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san} (${m.classification})`)
          .join(', ')}.`
      : 'No forced brilliant sacrifices were played; the battle was decided primarily by accuracy and error avoidance.';

  const missed = classifiedMoves.filter(
    (m) =>
      (m.classification === 'mistake' || m.classification === 'blunder') &&
      m.bestMoveSan &&
      m.bestMoveSan !== m.san
  );
  const missedCombinations =
    missed.length > 0
      ? `Key missed continuations: ${missed
          .slice(0, 3)
          .map(
            (m) =>
              `on move ${m.moveNumber}${m.color === 'b' ? '...' : '.'} played ${m.san} instead of ${m.bestMoveSan} (lost ${(m.evalLossCp / 100).toFixed(2)})`
          )
          .join('; ')}.`
      : 'Neither side missed a major winning tactical combination according to engine evaluation.';

  const inaccuracies = classifiedMoves.filter((m) => m.classification === 'inaccuracy');
  const positionalMistakes =
    inaccuracies.length > 0
      ? `${inaccuracies.length} minor inaccurac${inaccuracies.length === 1 ? 'y' : 'ies'} slightly shifted the balance (${inaccuracies
          .slice(0, 3)
          .map((m) => `${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san}`)
          .join(', ')}).`
      : 'Positional play was remarkably clean with zero minor inaccuracies flagged.';

  const endgameErrors = endgameMoves.filter(
    (m) => m.classification === 'mistake' || m.classification === 'blunder'
  );
  const endgameTechnique =
    endgameMoves.length === 0
      ? 'The game was decided before reaching a simplified endgame.'
      : endgameErrors.length === 0
      ? `The ${endgameMoves.length}-ply endgame was handled accurately without major errors.`
      : `The endgame (${endgameMoves.length} plies) proved decisive, with ${endgameErrors.length} critical error${endgameErrors.length === 1 ? '' : 's'} at ${endgameErrors
          .slice(0, 2)
          .map((m) => `${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san}`)
          .join(', ')}.`;

  const decisiveMoments =
    turningPoints.length > 0
      ? turningPoints
          .slice(0, 3)
          .map(
            (tp) =>
              `Move ${tp.moveNumber}${tp.color === 'b' ? '...' : '.'}${tp.san} (${tp.evalBeforeLabel} → ${tp.evalAfterLabel}${
                tp.bestMoveSan && tp.bestMoveSan !== tp.san ? `, best was ${tp.bestMoveSan}` : ''
              })`
          )
          .join(' | ')
      : 'The evaluation remained relatively steady throughout the game.';

  return {
    whiteName,
    blackName,
    result,
    winnerLabel,
    openingName,
    totalPlies: classifiedMoves.length,
    totalFullMoves: Math.ceil(classifiedMoves.length / 2),
    whiteAccuracy,
    blackAccuracy,
    whiteSummary,
    blackSummary,
    turningPoints,
    review: {
      openingPerformance,
      middlegameStrategy,
      tacticalOpportunities,
      missedCombinations,
      positionalMistakes,
      endgameTechnique,
      decisiveMoments,
    },
    moves: classifiedMoves,
  };
}

/**
 * Formats a verified engine analysis report into a structured Markdown coaching summary
 * (used both as grounded context for Gemini AI and as an engine-verified fallback if AI API is offline).
 */
export function formatEngineReportForChat(report: FullGameAnalysisReport): string {
  const topMistakes = report.moves
    .filter((m) => m.classification === 'blunder' || m.classification === 'mistake')
    .slice(0, 5);
  const topGood = report.moves
    .filter((m) => m.classification === 'brilliant' || m.classification === 'great')
    .slice(0, 4);

  const lines: string[] = [
    `### Engine-Verified Game Analysis: ${report.whiteName} vs ${report.blackName}`,
    `**Result**: ${report.winnerLabel} (${report.result}) · **Total Moves**: ${report.totalFullMoves} (${report.totalPlies} plies)`,
    `**Opening**: ${report.openingName}`,
    `**Accuracy**: White **${report.whiteAccuracy}%** · Black **${report.blackAccuracy}%**`,
    '',
    '#### Move Classification Summary',
    `- **${report.whiteName} (White)**: ${report.whiteSummary.counts.brilliant} Brilliant, ${report.whiteSummary.counts.great} Great, ${report.whiteSummary.counts.best} Best, ${report.whiteSummary.counts.excellent} Excellent, ${report.whiteSummary.counts.good} Good, ${report.whiteSummary.counts.book} Book, ${report.whiteSummary.counts.inaccuracy} Inaccuracies, ${report.whiteSummary.counts.mistake} Mistakes, ${report.whiteSummary.counts.blunder} Blunders`,
    `- **${report.blackName} (Black)**: ${report.blackSummary.counts.brilliant} Brilliant, ${report.blackSummary.counts.great} Great, ${report.blackSummary.counts.best} Best, ${report.blackSummary.counts.excellent} Excellent, ${report.blackSummary.counts.good} Good, ${report.blackSummary.counts.book} Book, ${report.blackSummary.counts.inaccuracy} Inaccuracies, ${report.blackSummary.counts.mistake} Mistakes, ${report.blackSummary.counts.blunder} Blunders`,
    '',
    '#### Game Review',
    `- **Opening**: ${report.review.openingPerformance}`,
    `- **Middlegame**: ${report.review.middlegameStrategy}`,
    `- **Tactics**: ${report.review.tacticalOpportunities}`,
    `- **Missed Opportunities**: ${report.review.missedCombinations}`,
    `- **Positional Notes**: ${report.review.positionalMistakes}`,
    `- **Endgame**: ${report.review.endgameTechnique}`,
    `- **Decisive Moments**: ${report.review.decisiveMoments}`,
  ];

  if (topGood.length > 0) {
    lines.push('', '#### Standout Moves');
    for (const m of topGood) {
      lines.push(
        `- **${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san}** (${m.classification.toUpperCase()}): ${m.coachFeedback.playedExplanation}`
      );
    }
  }

  if (topMistakes.length > 0) {
    lines.push('', '#### Key Mistakes & Blunders');
    for (const m of topMistakes) {
      lines.push(
        `- **${m.moveNumber}${m.color === 'b' ? '...' : '.'}${m.san}** (${m.classification.toUpperCase()}, ${m.evalBeforeLabel} → ${m.evalAfterLabel}): ${m.coachFeedback.playedExplanation}${
          m.bestMoveSan && m.bestMoveSan !== m.san ? ` **Best was ${m.bestMoveSan}.**` : ''
        }`
      );
    }
  }

  lines.push(
    '',
    '*You can ask follow-up questions about any specific move (e.g., "Why was move 12 a mistake?" or "Where did I lose my advantage?").*'
  );

  return lines.join('\n');
}
