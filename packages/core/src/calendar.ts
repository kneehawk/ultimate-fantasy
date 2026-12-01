import type { LeagueSettings, Sport, SportWindow } from './types';

export interface ScoringWeek {
  /** 1-based week number across the whole season. */
  number: number;
  half: 1 | 2;
  /** ISO dates, inclusive. Weeks run Monday to Sunday. */
  start: string;
  end: string;
}

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Splits the season into Monday-Sunday scoring weeks. The first week runs from
 * seasonStart to the first Sunday; the last week ends on seasonEnd. A week that
 * would straddle secondHalfStart is cut there so each half has whole weeks.
 */
export function seasonWeeks(s: Pick<LeagueSettings, 'seasonStart' | 'seasonEnd' | 'secondHalfStart'>): ScoringWeek[] {
  const end = toMs(s.seasonEnd);
  const split = toMs(s.secondHalfStart);
  const weeks: ScoringWeek[] = [];
  let cur = toMs(s.seasonStart);
  while (cur <= end) {
    const dow = new Date(cur).getUTCDay(); // 0 = Sunday
    let weekEnd = cur + ((7 - dow) % 7) * DAY;
    if (cur < split && weekEnd >= split) weekEnd = split - DAY;
    weekEnd = Math.min(weekEnd, end);
    weeks.push({ number: weeks.length + 1, half: cur < split ? 1 : 2, start: toIso(cur), end: toIso(weekEnd) });
    cur = weekEnd + DAY;
  }
  return weeks;
}

/** Sports whose regular season overlaps the given week. */
export function activeSports(week: Pick<ScoringWeek, 'start' | 'end'>, windows: SportWindow[]): Sport[] {
  const ws = toMs(week.start);
  const we = toMs(week.end);
  return windows.filter((w) => toMs(w.start) <= we && toMs(w.end) >= ws).map((w) => w.sport);
}
