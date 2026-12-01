import type { Sport, SportWindow, StatLine } from '@uf/core';

export interface ProviderPlayer {
  providerId: string;
  sport: Sport;
  fullName: string;
  proTeam: string | null;
  positions: string[];
  injuryStatus: string | null;
}

export interface ProviderGameStats {
  providerPlayerId: string;
  gameId: string;
  gameDate: string;
  stats: StatLine;
}

/**
 * Everything the app needs from a stats feed. Each provider gets one adapter,
 * so switching feeds (e.g. to a paid one later) touches only this package.
 */
export interface StatsProvider {
  readonly name: string;
  seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow>;
  players(sport: Sport): Promise<ProviderPlayer[]>;
  /** Box-score stats for all games played on an ISO date, mapped to our stat names. */
  gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]>;
}
