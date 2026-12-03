export * from './provider';
export * from './windows';
export * from './fixture';
export * from './balldontlie';
import { BallDontLieProvider } from './balldontlie';
import { FixtureProvider } from './fixture';
import type { StatsProvider } from './provider';

/** The configured feed: balldontlie when STATS_API_KEY is set, fixtures otherwise. */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): StatsProvider {
  if (env.STATS_PROVIDER !== 'fixture' && env.STATS_API_KEY) return new BallDontLieProvider(env.STATS_API_KEY);
  return new FixtureProvider();
}
