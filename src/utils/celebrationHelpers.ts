const COMPLETED_VARIATIONS_KEY = 'chess-openings-completed-variations';

/**
 * Resolves the display name from the user's profile.
 * Never hardcodes any personal name; falls back to "Chess Champion" when unavailable.
 */
export function resolveCelebrationName(rawName?: string | null): string {
  const cleaned = (rawName || '').trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : 'Chess Champion';
}

export function getCompletedVariationIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(COMPLETED_VARIATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function hasCompletedVariation(variationId: string): boolean {
  if (!variationId) return false;
  return getCompletedVariationIds().includes(variationId);
}

/**
 * Marks a variation as completed in localStorage.
 * Returns `true` ONLY on the first completion of this variation (triggering celebration once),
 * and `false` if the user had already completed it previously.
 */
export function markVariationCompleted(variationId: string): boolean {
  if (!variationId || typeof window === 'undefined') return false;
  const existing = getCompletedVariationIds();
  if (existing.includes(variationId)) {
    return false;
  }
  try {
    localStorage.setItem(COMPLETED_VARIATIONS_KEY, JSON.stringify([...existing, variationId]));
  } catch {
    // Ignore storage quota errors
  }
  return true;
}

export function clearCompletedVariationsForTest(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(COMPLETED_VARIATIONS_KEY);
  } catch {}
}
