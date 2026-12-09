import gmGamesJson from './grandmasterGamesData.json';
import { GrandmasterGame } from '../types/chess';
import { VERIFIED_GRANDMASTER_GAMES } from './verifiedGrandmasterGames';
import {
  auditGrandmasterDatabase,
  GmDatabaseAuditReport,
  validateGrandmasterGame,
} from '../utils/gmGameValidator';

const legacyRawGamesByVariation: Record<string, GrandmasterGame[]> =
  gmGamesJson as unknown as Record<string, GrandmasterGame[]>;

// Build verified lookup indexed by both variationId and openingId (strictly passing runtime validator!)
const verifiedByVariation: Record<string, GrandmasterGame[]> = {};
const verifiedByOpening: Record<string, GrandmasterGame[]> = {};

for (const game of VERIFIED_GRANDMASTER_GAMES) {
  const check = validateGrandmasterGame(game);
  if (check.status !== 'Verified') continue;

  if (!verifiedByVariation[game.variationId]) {
    verifiedByVariation[game.variationId] = [];
  }
  verifiedByVariation[game.variationId].push(game);

  if (!verifiedByOpening[game.openingId]) {
    verifiedByOpening[game.openingId] = [];
  }
  verifiedByOpening[game.openingId].push(game);
}

/**
 * Exports ONLY historically verified Grandmaster games.
 * Legacy synthetic/unverified/impossible records (such as Carlsen vs Tal 2013 or Aronian vs Capablanca 2016)
 * are strictly excluded from display.
 */
export const grandmasterGamesByVariation: Record<string, GrandmasterGame[]> = verifiedByVariation;

/**
 * Returns verified historical Grandmaster games for a specific variation.
 * Never returns unverified or fabricated records.
 */
export function getGamesForVariation(variationId: string, openingId?: string): GrandmasterGame[] {
  const exact = verifiedByVariation[variationId];
  if (exact && exact.length > 0) return exact;
  if (openingId && verifiedByOpening[openingId]) {
    return verifiedByOpening[openingId];
  }
  return [];
}

/**
 * Returns a specific verified Grandmaster game by ID.
 */
export function getGameById(gameId: string): GrandmasterGame | undefined {
  return VERIFIED_GRANDMASTER_GAMES.find((g) => g.id === gameId || g.game_id === gameId);
}

/**
 * Audits both the legacy raw database and the active verified archive.
 */
export function runFullGrandmasterDatabaseAudit(
  variationMovesById: Record<string, string[]> = {}
): {
  legacyAudit: GmDatabaseAuditReport;
  activeAudit: GmDatabaseAuditReport;
} {
  const legacyAudit = auditGrandmasterDatabase(
    legacyRawGamesByVariation,
    variationMovesById,
    VERIFIED_GRANDMASTER_GAMES.length
  );
  const activeAudit = auditGrandmasterDatabase(
    verifiedByVariation,
    variationMovesById,
    VERIFIED_GRANDMASTER_GAMES.length
  );
  return { legacyAudit, activeAudit };
}
