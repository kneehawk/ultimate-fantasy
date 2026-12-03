import { describe, expect, it } from 'vitest';
import { EspnProvider, nbaStatLineFromEspn } from '../src/espn';
import { providerFromEnv } from '../src/index';

// Shapes copied from real responses (scoreboard?dates=20261202, summary?event=401910076).
const KEYS = ['minutes', 'points', 'fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted',
  'freeThrowsMade-freeThrowsAttempted', 'rebounds', 'assists', 'turnovers', 'steals', 'blocks', 'offensiveRebounds',
  'defensiveRebounds', 'fouls', 'plusMinus'];
const event = (id: string, name: string, state: string) => ({
  id, date: '2026-12-03T00:00Z', shortName: 'MEM @ DET', status: { type: { name, state, completed: state === 'post' } },
});
const responses: Record<string, unknown> = {
  '/apis/site/v2/sports/basketball/nba/scoreboard': {
    events: [event('401910076', 'STATUS_FINAL', 'post'), event('2', 'STATUS_SCHEDULED', 'pre'), event('3', 'STATUS_POSTPONED', 'post')],
  },
  '/apis/site/v2/sports/basketball/nba/summary': {
    boxscore: { players: [{ team: { id: '29', abbreviation: 'MEM' }, statistics: [{ keys: KEYS, athletes: [
      { athlete: { id: '4594326', displayName: 'Kris Murray', position: { abbreviation: 'F' } }, stats: ['30', '3', '1-5', '0-3', '1-2', '7', '0', '2', '2', '0', '3', '4', '2', '-6'] },
      { athlete: { id: '9', displayName: 'Bench Guy', position: { abbreviation: 'G' } }, stats: [], didNotPlay: true },
    ] }] }] },
  },
};
const fakeFetch = (calls: string[]) => (async (url: string) => {
  calls.push(url);
  return Response.json(responses[new URL(url).pathname]);
}) as unknown as typeof fetch;

describe('EspnProvider', () => {
  it('reads games with status', async () => {
    const p = new EspnProvider(fakeFetch([]), async () => {}, 0);
    const gs = await p.games('NBA', '2026-12-02');
    expect(gs.map((g) => [g.providerId, g.status, g.label, g.startsAt])).toEqual([
      ['NBA:espn401910076', 'final', 'MEM @ DET', '2026-12-03T00:00Z'],
      ['NBA:espn2', 'scheduled', 'MEM @ DET', '2026-12-03T00:00Z'],
      ['NBA:espn3', 'postponed', 'MEM @ DET', '2026-12-03T00:00Z'],
    ]);
  });

  it('reads box scores for started games, skipping DNPs', async () => {
    const calls: string[] = [];
    const p = new EspnProvider(fakeFetch(calls), async () => {}, 0);
    const stats = await p.gameStats('NBA', '2026-12-02');
    expect(calls[0]).toContain('scoreboard?dates=20261202');
    expect(calls.filter((c) => c.includes('summary'))).toHaveLength(2); // final + postponed, not scheduled
    expect(stats[0]).toMatchObject({
      providerPlayerId: 'NBA:espn4594326', gameId: 'NBA:espn401910076', gameDate: '2026-12-02',
      stats: { minutes: 30, points: 3, rebounds: 7, assists: 0, turnovers: 2, steals: 2, blocks: 0, threes: 0 },
      player: { fullName: 'Kris Murray', proTeam: 'MEM', positions: ['F'] },
    });
    expect(stats.some((s) => s.providerPlayerId === 'NBA:espn9')).toBe(false);
  });

  it('parses made-attempted pairs', () => {
    expect(nbaStatLineFromEspn(KEYS, ['36', '28', '10-19', '4-9', '4-4', '5', '7', '3', '1', '1', '1', '4', '2', '+8']).threes).toBe(4);
  });
});

describe('providerFromEnv', () => {
  it('defaults to ESPN and needs a key for balldontlie', () => {
    expect(providerFromEnv({}).name).toBe('espn');
    expect(providerFromEnv({ STATS_PROVIDER: 'fixture' }).name).toBe('fixture');
    expect(() => providerFromEnv({ STATS_PROVIDER: 'balldontlie' })).toThrow(/STATS_API_KEY/);
  });
});
