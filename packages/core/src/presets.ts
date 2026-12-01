import type { LeagueSettings, Sport, SportSettings } from './types';

export const DEFAULT_SPORTS: Record<Sport, SportSettings> = {
  NFL: {
    enabled: true,
    weight: 1,
    lineupLock: 'weekly',
    roster: { starters: { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 1, K: 1, DST: 1 }, bench: 3, injured: 1 },
    scoring: {
      passYards: 0.04, passTD: 4, interception: -2,
      rushYards: 0.1, rushTD: 6, receptions: 0.5, recYards: 0.1, recTD: 6,
      fumbleLost: -2, fieldGoal: 3, extraPoint: 1,
    },
  },
  NHL: {
    enabled: true,
    weight: 1,
    lineupLock: 'daily',
    roster: { starters: { C: 2, W: 4, D: 4, G: 2 }, bench: 3, injured: 1 },
    scoring: {
      goals: 3, assists: 2, shotsOnGoal: 0.4, blocks: 0.5, plusMinus: 0.5,
      goalieWins: 4, saves: 0.2, goalsAgainst: -1, shutouts: 3,
    },
  },
  NBA: {
    enabled: true,
    weight: 1,
    lineupLock: 'daily',
    roster: { starters: { PG: 1, SG: 1, SF: 1, PF: 1, C: 1, G: 1, F: 1, UTIL: 2 }, bench: 3, injured: 1 },
    scoring: {
      points: 1, rebounds: 1.2, assists: 1.5, steals: 3, blocks: 3, turnovers: -1, threes: 0.5,
    },
  },
  MLB: {
    enabled: true,
    weight: 1,
    lineupLock: 'daily',
    roster: {
      starters: { C: 1, '1B': 1, '2B': 1, '3B': 1, SS: 1, OF: 3, UTIL: 1, SP: 2, RP: 2, P: 2 },
      bench: 3,
      injured: 1,
    },
    scoring: {
      runs: 1, hits: 1, doubles: 1, triples: 2, homeRuns: 4, rbi: 1, stolenBases: 2, walks: 1, strikeouts: -0.5,
      inningsPitched: 3, pitcherStrikeouts: 1, wins: 5, saves: 5, earnedRuns: -2,
    },
  },
};

/** Default league for a season that starts on Sep 1 of `year`. */
export function standardLeague(name: string, year: number, teamCount = 10): LeagueSettings {
  return {
    version: 1,
    name,
    teamCount,
    seasonStart: `${year}-09-01`,
    seasonEnd: `${year + 1}-09-26`,
    secondHalfStart: `${year + 1}-04-19`,
    sports: structuredClone(DEFAULT_SPORTS),
    normalization: 'zscore',
    playoffTeams: 4,
    playoffWeeks: 2,
    waivers: 'rolling',
  };
}
