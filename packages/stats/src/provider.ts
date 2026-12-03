import type { Sport, SportWindow, StatLine } from '@uf/core';

export interface ProviderPlayer {
  /** Stable id, "<SPORT>:<feed id>", e.g. "NBA:237". */
  providerId: string;
  sport: Sport;
  fullName: string;
  proTeam: string | null;
  positions: string[];
  injuryStatus: string | null;
}

export type GameStatus = 'scheduled' | 'in_progress' | 'final' | 'postponed';

export interface ProviderGame {
  providerId: string;
  sport: Sport;
  /** ISO date the league counts the game on (US Eastern). */
  gameDate: string;
  /** ISO timestamp of tip-off/first pitch, if known. */
  startsAt: string | null;
  status: GameStatus;
  /** Short label, e.g. "BOS @ NYK". */
  label: string;
}

export interface ProviderGameStats {
  providerPlayerId: string;
  gameId: string;
  gameDate: string;
  stats: StatLine;
  /** The player as the box score describes them, so unknown players can be added. */
  player?: ProviderPlayer;
}

/**
 * Everything the app needs from a stats feed. Each provider gets one adapter,
 * so switching feeds (e.g. to a paid one later) touches only this package.
 */
export interface StatsProvider {
  readonly name: string;
  seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow>;
  /** Players currently on a pro roster. */
  players(sport: Sport): Promise<ProviderPlayer[]>;
  /** Games scheduled on an ISO date, with their current status. */
  games(sport: Sport, date: string): Promise<ProviderGame[]>;
  /** Box-score stats for all games played on an ISO date, mapped to our stat names. */
  gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]>;
}
