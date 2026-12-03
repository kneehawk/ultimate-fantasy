import type { Sport } from '@uf/core';

/**
 * Approximate regular-season windows by season start year. Close enough for
 * deciding which sports are active; exact dates come from the schedule feed.
 */
export const SEASON_WINDOWS: Record<Sport, (y: number) => [string, string]> = {
  NFL: (y) => [`${y}-09-09`, `${y + 1}-01-09`],
  NHL: (y) => [`${y}-10-07`, `${y + 1}-04-15`],
  NBA: (y) => [`${y}-10-20`, `${y + 1}-04-11`],
  MLB: (y) => [`${y}-03-26`, `${y}-09-26`],
};

/** The season start year a date falls in, for sports whose seasons span new year. */
export function seasonYearFor(sport: Sport, isoDate: string): number {
  const y = Number(isoDate.slice(0, 4));
  if (sport === 'MLB') return y;
  return Number(isoDate.slice(5, 7)) >= 8 ? y : y - 1;
}
