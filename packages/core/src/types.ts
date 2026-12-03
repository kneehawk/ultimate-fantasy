export const SPORTS = ['NFL', 'NHL', 'NBA', 'MLB', 'WNBA'] as const;
export type Sport = (typeof SPORTS)[number];

/** Sports a league can include today: the ones with a working stats feed. */
export const LIVE_SPORTS: Sport[] = ['NBA', 'NHL', 'WNBA'];

export const SPORT_NAMES: Record<Sport, string> = {
  NFL: 'NFL football', NHL: 'NHL hockey', NBA: 'NBA basketball', MLB: 'MLB baseball', WNBA: 'WNBA basketball',
};

/** Starting slots by position code, e.g. { QB: 1, RB: 2, FLEX: 1 }. */
export type SlotCounts = Record<string, number>;

export interface RosterConfig {
  starters: SlotCounts;
  bench: number;
  injured: number;
}

/** Fantasy points per unit of a stat, e.g. { points: 1, rebounds: 1.2 }. */
export type ScoringRules = Record<string, number>;

export interface SportSettings {
  enabled: boolean;
  roster: RosterConfig;
  scoring: ScoringRules;
  /** Relative weight of this sport in the weekly team score. */
  weight: number;
  lineupLock: 'daily' | 'weekly';
}

export type Normalization = 'zscore' | 'multiplier';

/**
 * Everything a commissioner can configure. Stored as one versioned JSON
 * document so new options don't need schema migrations.
 */
export interface LeagueSettings {
  version: 1;
  name: string;
  teamCount: number;
  /** ISO date the fantasy season starts (default Sep 1). */
  seasonStart: string;
  /** ISO date the fantasy season ends (last day of MLB regular season). */
  seasonEnd: string;
  /** ISO date the second half starts; standings reset here. */
  secondHalfStart: string;
  sports: Record<Sport, SportSettings>;
  normalization: Normalization;
  /** Teams that make each half's playoffs. */
  playoffTeams: number;
  /** Weeks at the end of each half used for playoffs. */
  playoffWeeks: number;
  waivers: 'rolling';
}

/** A player's stats for one scoring period, keyed by stat name. */
export type StatLine = Record<string, number>;

/** Regular-season window for one sport in one year. */
export interface SportWindow {
  sport: Sport;
  start: string;
  end: string;
}
