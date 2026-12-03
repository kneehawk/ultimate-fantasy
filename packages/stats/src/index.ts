export * from './provider';
export * from './windows';
export * from './fixture';
export * from './espn';
export * from './balldontlie';
import { BallDontLieProvider } from './balldontlie';
import { EspnProvider } from './espn';
import { FixtureProvider } from './fixture';
import type { StatsProvider } from './provider';

/**
 * The configured feed, chosen by STATS_PROVIDER:
 * - "espn" (default): ESPN's free public feed, no key needed.
 * - "balldontlie": paid, official API; needs STATS_API_KEY.
 * - "fixture": made-up offline data for development and tests.
 */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): StatsProvider {
  switch (env.STATS_PROVIDER ?? 'espn') {
    case 'fixture':
      return new FixtureProvider();
    case 'balldontlie':
      if (!env.STATS_API_KEY) throw new Error('STATS_PROVIDER=balldontlie needs STATS_API_KEY.');
      return new BallDontLieProvider(env.STATS_API_KEY);
    case 'espn':
      return new EspnProvider();
    default:
      throw new Error(`Unknown STATS_PROVIDER "${env.STATS_PROVIDER}". Use espn, balldontlie or fixture.`);
  }
}
