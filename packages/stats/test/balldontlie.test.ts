import { describe, expect, it } from 'vitest';
import { BallDontLieProvider } from '../src/balldontlie';

const team = (id: number, abbreviation: string) => ({ id, abbreviation });
const game = { id: 9001, date: '2026-12-02', datetime: '2026-12-03T00:30:00Z', status: 'Final', status_state: 'final', home_team: team(2, 'BOS'), visitor_team: team(20, 'NYK') };

function fakeFetch(pages: Record<string, unknown[]>, calls: string[]) {
  let rateLimited = false;
  return (async (url: string, init?: RequestInit) => {
    calls.push(url);
    expect((init?.headers as Record<string, string>).Authorization).toBe('KEY');
    if (!rateLimited) {
      rateLimited = true;
      return new Response('', { status: 429, headers: { 'retry-after': '0' } });
    }
    const u = new URL(url);
    const body = pages[u.pathname]!;
    const cursor = u.searchParams.get('cursor');
    // Two pages: the first returns next_cursor 1.
    if (!cursor) return Response.json({ data: [body[0]], meta: { next_cursor: body.length > 1 ? 1 : undefined, per_page: 100 } });
    return Response.json({ data: body.slice(1), meta: { per_page: 100 } });
  }) as unknown as typeof fetch;
}

describe('BallDontLieProvider', () => {
  it('pages through stats, retries on 429 and maps fields', async () => {
    const calls: string[] = [];
    const rows = [
      { min: '34:30', pts: 31, reb: 8, ast: 6, stl: 2, blk: 1, turnover: 3, fg3m: 4, player: { id: 237, first_name: 'Jay', last_name: 'Tee', position: 'F-G' }, team: team(2, 'BOS'), game },
      { min: '0', pts: null, reb: null, ast: null, stl: null, blk: null, turnover: null, fg3m: null, player: { id: 5, first_name: 'Ben', last_name: 'Ch', position: '' }, team: team(20, 'NYK'), game },
    ];
    const p = new BallDontLieProvider('KEY', fakeFetch({ '/v1/stats': rows }, calls), async () => {});
    const stats = await p.gameStats('NBA', '2026-12-02');
    expect(calls).toHaveLength(3);
    expect(calls[1]).toContain('dates%5B%5D=2026-12-02');
    expect(calls[2]).toContain('cursor=1');
    expect(stats[0]).toMatchObject({
      providerPlayerId: 'NBA:237', gameId: 'NBA:9001', gameDate: '2026-12-02',
      stats: { minutes: 35, points: 31, rebounds: 8, assists: 6, steals: 2, blocks: 1, turnovers: 3, threes: 4 },
      player: { fullName: 'Jay Tee', proTeam: 'BOS', positions: ['F', 'G'] },
    });
    expect(stats[1]!.stats.points).toBe(0);
  });

  it('maps game status and labels', async () => {
    const p = new BallDontLieProvider('KEY', fakeFetch({ '/v1/games': [game, { ...game, id: 2, status: '3rd Qtr', status_state: 'in_progress' }] }, []), async () => {});
    const gs = await p.games('NBA', '2026-12-02');
    expect(gs.map((g) => [g.status, g.label])).toEqual([['final', 'NYK @ BOS'], ['in_progress', 'NYK @ BOS']]);
  });

  it('explains a 401', async () => {
    const p = new BallDontLieProvider('KEY', (async () => new Response('', { status: 401 })) as unknown as typeof fetch);
    await expect(p.players('NBA')).rejects.toThrow(/ALL-STAR/);
  });
});
