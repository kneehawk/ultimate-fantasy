import type { Sport, SportWindow } from '@uf/core';
import type { ProviderGameStats, ProviderPlayer, StatsProvider } from './provider';

/** Approximate regular-season windows, used for local dev and tests. */
const WINDOWS: Record<Sport, (y: number) => [string, string]> = {
  NFL: (y) => [`${y}-09-09`, `${y + 1}-01-09`],
  NHL: (y) => [`${y}-10-07`, `${y + 1}-04-15`],
  NBA: (y) => [`${y}-10-20`, `${y + 1}-04-11`],
  MLB: (y) => [`${y}-03-26`, `${y}-09-26`],
};

/** Offline provider with fixed data, so the app runs without an API key. */
export class FixtureProvider implements StatsProvider {
  readonly name = 'fixture';
  constructor(
    private readonly data: { players: ProviderPlayer[]; stats: ProviderGameStats[] } = { players: [], stats: [] },
  ) {}
  async seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow> {
    const [start, end] = WINDOWS[sport](seasonYear);
    return { sport, start, end };
  }
  async players(sport: Sport) {
    return this.data.players.filter((p) => p.sport === sport);
  }
  async gameStats(_sport: Sport, date: string) {
    return this.data.stats.filter((s) => s.gameDate === date);
  }
}
