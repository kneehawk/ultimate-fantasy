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
  WNBA: (y) => [`${y}-05-15`, `${y}-09-14`],
};

/** The season start year a date falls in, for sports whose seasons span new year. */
export function seasonYearFor(sport: Sport, isoDate: string): number {
  const y = Number(isoDate.slice(0, 4));
  if (sport === 'MLB' || sport === 'WNBA') return y;
  return Number(isoDate.slice(5, 7)) >= 8 ? y : y - 1;
}

/** The season in progress on `today`, or the most recent one if it's the off-season. */
export function latestSeason(sport: Sport, today: string): [string, string] {
  const y = seasonYearFor(sport, today);
  const w = SEASON_WINDOWS[sport](y);
  return w[0] <= today ? w : SEASON_WINDOWS[sport](y - 1);
}

/** The season in progress on `today`, or the next one if it's the off-season. */
export function upcomingSeason(sport: Sport, today: string): [string, string] {
  const y = seasonYearFor(sport, today);
  for (const year of [y - 1, y, y + 1]) {
    const w = SEASON_WINDOWS[sport](year);
    if (w[1] >= today) return w;
  }
  return SEASON_WINDOWS[sport](y + 1);
}

/** True if `date` is inside some regular season of the sport. */
export function inSeason(sport: Sport, date: string): boolean {
  const [start, end] = latestSeason(sport, date);
  return start <= date && date <= end;
}

