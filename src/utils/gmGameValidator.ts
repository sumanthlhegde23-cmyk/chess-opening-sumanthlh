import { Chess } from 'chess.js';
import { GrandmasterGame, VerificationStatus } from '../types/chess';

export interface PlayerLifespan {
  birthYear: number;
  deathYear?: number;
  activeFrom: number;
  activeTo?: number;
}

/**
 * Historical birth/death and competitive career records for Grandmasters.
 * Used to detect historically impossible pairings (e.g. Carlsen vs Tal 2013, Aronian vs Capablanca 2016).
 */
export const GRANDMASTER_LIFESPANS: Record<string, PlayerLifespan> = {
  'paul morphy': { birthYear: 1837, deathYear: 1884, activeFrom: 1850, activeTo: 1869 },
  'adolf anderssen': { birthYear: 1818, deathYear: 1879, activeFrom: 1842, activeTo: 1878 },
  'jean dufresne': { birthYear: 1829, deathYear: 1893, activeFrom: 1848, activeTo: 1880 },
  'richard reti': { birthYear: 1889, deathYear: 1929, activeFrom: 1908, activeTo: 1929 },
  'efim bogoljubov': { birthYear: 1889, deathYear: 1952, activeFrom: 1909, activeTo: 1952 },
  'jose raul capablanca': { birthYear: 1888, deathYear: 1942, activeFrom: 1901, activeTo: 1942 },
  'alexander alekhine': { birthYear: 1892, deathYear: 1946, activeFrom: 1907, activeTo: 1946 },
  'aaron nimzowitsch': { birthYear: 1886, deathYear: 1935, activeFrom: 1904, activeTo: 1935 },
  'frank marshall': { birthYear: 1877, deathYear: 1944, activeFrom: 1894, activeTo: 1941 },
  'mikhail botvinnik': { birthYear: 1911, deathYear: 1995, activeFrom: 1925, activeTo: 1970 },
  'mikhail tal': { birthYear: 1936, deathYear: 1992, activeFrom: 1951, activeTo: 1992 },
  'bobby fischer': { birthYear: 1943, deathYear: 2008, activeFrom: 1955, activeTo: 1992 },
  'robert byrne': { birthYear: 1928, deathYear: 2013, activeFrom: 1946, activeTo: 1985 },
  'samuel reshevsky': { birthYear: 1911, deathYear: 1992, activeFrom: 1920, activeTo: 1990 },
  'boris spassky': { birthYear: 1937, deathYear: 2025, activeFrom: 1949, activeTo: 2010 },
  'viktor korchnoi': { birthYear: 1931, deathYear: 2016, activeFrom: 1947, activeTo: 2015 },
  'anatoly karpov': { birthYear: 1951, activeFrom: 1963 },
  'garry kasparov': { birthYear: 1963, activeFrom: 1975 },
  'viswanathan anand': { birthYear: 1969, activeFrom: 1983 },
  'vassily ivanchuk': { birthYear: 1969, activeFrom: 1985 },
  'michael adams': { birthYear: 1971, activeFrom: 1986 },
  'gata kamsky': { birthYear: 1974, activeFrom: 1987 },
  'vladimir kramnik': { birthYear: 1975, activeFrom: 1987 },
  'veselin topalov': { birthYear: 1975, activeFrom: 1988 },
  'peter svidler': { birthYear: 1976, activeFrom: 1990 },
  'levon aronian': { birthYear: 1982, activeFrom: 1994 },
  'hikaru nakamura': { birthYear: 1987, activeFrom: 1998 },
  'magnus carlsen': { birthYear: 1990, activeFrom: 2000 },
  'ian nepomniachtchi': { birthYear: 1990, activeFrom: 2000 },
  'maxime vachier-lagrave': { birthYear: 1990, activeFrom: 2001 },
  'fabiano caruana': { birthYear: 1992, activeFrom: 2002 },
  'ding liren': { birthYear: 1992, activeFrom: 2003 },
  'wesley so': { birthYear: 1993, activeFrom: 2004 },
  'alireza firouzja': { birthYear: 2003, activeFrom: 2013 },
  'duke karl': { birthYear: 1804, deathYear: 1873, activeFrom: 1830, activeTo: 1870 },
};

const TOURNAMENT_YEAR_RANGES: Record<string, { start: number; end?: number }> = {
  'sinquefield cup': { start: 2013 },
  'norway chess': { start: 2013 },
  'fide grand swiss': { start: 2019 },
  'tal memorial': { start: 2006, end: 2018 },
  'linares super tournament': { start: 1978, end: 2010 },
  'fide world cup': { start: 2000 },
  'dortmund sparkassen': { start: 1973 },
  'biel international': { start: 1968 },
  'tata steel': { start: 1938 },
  'candidates tournament': { start: 1950 },
  'chess olympiad': { start: 1927 },
  'world chess championship': { start: 1886 },
};

export function normalizePlayerName(name: string): string {
  return (name || '')
    .replace(/^(GM|IM|FM|WGM|Master|Dr\.?)\s+/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function extractGameYear(game: GrandmasterGame): number | null {
  const raw = String(game.game_date || game.year || '');
  const match = raw.match(/\b(1[789]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

export interface GameValidationResult {
  gameId: string;
  status: VerificationStatus;
  issues: string[];
  isImpossibleDate: boolean;
  isDuplicate: boolean;
  isIllegalMoves: boolean;
  moveSignature: string;
}

export interface GmDatabaseAuditReport {
  totalChecked: number;
  verifiedCount: number;
  partiallyVerifiedCount: number;
  unverifiedCount: number;
  invalidCount: number;
  duplicateCount: number;
  impossibleDateCount: number;
  illegalMoveCount: number;
  correctedCount: number;
  sampleIssues: { gameId: string; white: string; black: string; year: number | string; issues: string[] }[];
}

export function validateGrandmasterGame(
  game: GrandmasterGame,
  variationMoves?: string[],
  seenSignatures?: Set<string>
): GameValidationResult {
  const issues: string[] = [];
  let isImpossibleDate = false;
  let isDuplicate = false;
  let isIllegalMoves = false;

  const whiteNorm = normalizePlayerName(game.white_player || game.white);
  const blackNorm = normalizePlayerName(game.black_player || game.black);
  const year = extractGameYear(game);

  if (!whiteNorm || !blackNorm) {
    issues.push('Missing player identity.');
  } else if (whiteNorm === blackNorm) {
    issues.push(`Player "${game.white}" is listed against themselves.`);
  }

  // 1. Historical lifespan & active career plausibility
  if (year === null) {
    issues.push('Missing or unreadable game date/year.');
  } else {
    const checkPlayer = (normName: string, displayName: string) => {
      const life = GRANDMASTER_LIFESPANS[normName];
      if (!life) return;
      if (year < life.birthYear + 7) {
        isImpossibleDate = true;
        issues.push(
          `${displayName} (born ${life.birthYear}) could not have played a master game in ${year}.`
        );
      }
      if (life.deathYear && year > life.deathYear) {
        isImpossibleDate = true;
        issues.push(
          `${displayName} died in ${life.deathYear} and could not have played in ${year}.`
        );
      }
    };
    checkPlayer(whiteNorm, game.white);
    checkPlayer(blackNorm, game.black);

    // 2. Event year plausibility
    const eventLower = (game.event || '').toLowerCase();
    for (const [evKey, range] of Object.entries(TOURNAMENT_YEAR_RANGES)) {
      if (eventLower.includes(evKey)) {
        if (year < range.start || (range.end && year > range.end)) {
          isImpossibleDate = true;
          issues.push(
            `Event "${game.event}" was not held in ${year} (active ${range.start}${range.end ? `–${range.end}` : '+'}).`
          );
        }
      }
    }
  }

  // 3. Validate move legality & checkmate/result consistency
  const chess = new Chess();
  const playedFens = new Set<string>([chess.fen().split(' ').slice(0, 3).join(' ')]);
  const moves = Array.isArray(game.moves) ? game.moves : [];

  if (moves.length === 0) {
    isIllegalMoves = true;
    issues.push('Game contains no moves.');
  } else {
    for (let i = 0; i < moves.length; i++) {
      try {
        const m = chess.move(moves[i]);
        if (!m) {
          isIllegalMoves = true;
          issues.push(`Illegal move "${moves[i]}" at ply ${i + 1}.`);
          break;
        }
        playedFens.add(chess.fen().split(' ').slice(0, 3).join(' '));
      } catch {
        isIllegalMoves = true;
        issues.push(`Illegal move "${moves[i]}" at ply ${i + 1}.`);
        break;
      }
    }

    if (!isIllegalMoves && chess.isCheckmate()) {
      const expectedResult = chess.turn() === 'w' ? '0-1' : '1-0';
      if (game.result !== expectedResult) {
        issues.push(
          `Result "${game.result}" contradicts final checkmate position (expected "${expectedResult}").`
        );
      }
    }
  }

  // 4. Opening / Variation move-sequence alignment (supports transpositions via FEN prefix)
  if (!isIllegalMoves && variationMoves && variationMoves.length > 0) {
    const varChess = new Chess();
    let varTargetFen: string | null = null;
    const checkPlies = Math.min(variationMoves.length, 6);
    for (let i = 0; i < checkPlies; i++) {
      try {
        if (!varChess.move(variationMoves[i])) break;
        varTargetFen = varChess.fen().split(' ').slice(0, 3).join(' ');
      } catch {
        break;
      }
    }
    if (varTargetFen && !playedFens.has(varTargetFen)) {
      issues.push(
        `Game moves do not reach the theoretical position for variation "${game.variationName}".`
      );
    }
  }

  // 5. Duplicate detection
  const moveSignature = `${whiteNorm}|${blackNorm}|${year ?? '?'}|${moves.slice(0, 20).join(' ')}`;
  if (seenSignatures) {
    if (seenSignatures.has(moveSignature)) {
      isDuplicate = true;
      issues.push('Duplicate game record detected.');
    } else {
      seenSignatures.add(moveSignature);
    }
  }

  // 6. Determine verification status — NEVER mark Verified unless source & reference are confirmed!
  let status: VerificationStatus;
  const hasFatalError =
    isImpossibleDate ||
    isIllegalMoves ||
    issues.some((msg) => msg.includes('contradicts') || msg.includes('themselves') || msg.includes('Missing player'));

  if (hasFatalError) {
    status = 'Invalid';
  } else if (
    game.verification_status === 'Verified' &&
    Boolean(game.source && game.source_reference) &&
    issues.length === 0
  ) {
    status = 'Verified';
  } else if (Boolean(game.source && game.source_reference) && issues.length <= 1) {
    status = 'Partially Verified';
  } else {
    status = 'Unverified';
    if (!game.source || !game.source_reference) {
      issues.push('No verified historical source or reference attached (synthetic/unverified record).');
    }
  }

  return {
    gameId: game.game_id || game.id,
    status,
    issues,
    isImpossibleDate,
    isDuplicate,
    isIllegalMoves,
    moveSignature,
  };
}

export function auditGrandmasterDatabase(
  gamesByVariation: Record<string, GrandmasterGame[]>,
  variationMovesById: Record<string, string[]> = {},
  correctedCount = 0
): GmDatabaseAuditReport {
  const seen = new Set<string>();
  const report: GmDatabaseAuditReport = {
    totalChecked: 0,
    verifiedCount: 0,
    partiallyVerifiedCount: 0,
    unverifiedCount: 0,
    invalidCount: 0,
    duplicateCount: 0,
    impossibleDateCount: 0,
    illegalMoveCount: 0,
    correctedCount,
    sampleIssues: [],
  };

  for (const [variationId, games] of Object.entries(gamesByVariation)) {
    const varMoves = variationMovesById[variationId];
    for (const game of games) {
      report.totalChecked += 1;
      const res = validateGrandmasterGame(game, varMoves, seen);
      if (res.status === 'Verified') report.verifiedCount += 1;
      else if (res.status === 'Partially Verified') report.partiallyVerifiedCount += 1;
      else if (res.status === 'Unverified') report.unverifiedCount += 1;
      else report.invalidCount += 1;

      if (res.isDuplicate) report.duplicateCount += 1;
      if (res.isImpossibleDate) report.impossibleDateCount += 1;
      if (res.isIllegalMoves) report.illegalMoveCount += 1;

      if (res.issues.length > 0 && report.sampleIssues.length < 15) {
        report.sampleIssues.push({
          gameId: res.gameId,
          white: game.white,
          black: game.black,
          year: game.year,
          issues: res.issues,
        });
      }
    }
  }

  return report;
}
