import type { Sport, SportWindow, StatLine } from '@uf/core';
import type { GameStatus, ProviderGame, ProviderGameStats, ProviderPlayer, StatsProvider } from './provider';
import { SEASON_WINDOWS } from './windows';

/** Subset of balldontlie's NBA objects that we read. Field names are theirs. */
interface BdlTeam { id: number; abbreviation: string }
interface BdlPlayer {
  id: number; first_name: string; last_name: string; position: string;
  team?: BdlTeam | null; team_id?: number | null;
}
interface BdlGame {
  id: number; date: string; datetime?: string | null; status: string; status_state?: string;
  home_team?: BdlTeam; visitor_team?: BdlTeam; home_team_id?: number; visitor_team_id?: number;
}
interface BdlStat {
  min: string | null; pts: number | null; reb: number | null; ast: number | null; stl: number | null;
  blk: number | null; turnover: number | null; fg3m: number | null;
  player: BdlPlayer; team: BdlTeam; game: BdlGame;
}
interface Page<T> { data: T[]; meta?: { next_cursor?: number | null } }

const BASE = 'https://api.balldontlie.io/v1';

/**
 * NBA adapter for balldontlie.io. Needs the ALL-STAR tier or above for
 * /stats and /players/active (the free tier only has players, teams, games).
 * Sends the key as a raw Authorization header, which is how their API wants it.
 */
export class BallDontLieProvider implements StatsProvider {
  readonly name = 'balldontlie';
  private teamAbbr = new Map<number, string>();

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow> {
    const [start, end] = SEASON_WINDOWS[sport](seasonYear);
    return { sport, start, end };
  }

  async players(sport: Sport): Promise<ProviderPlayer[]> {
    if (sport !== 'NBA') return [];
    const rows = await this.all<BdlPlayer>('/players/active', {});
    return rows.map((p) => this.player(p));
  }

  async games(sport: Sport, date: string): Promise<ProviderGame[]> {
    if (sport !== 'NBA') return [];
    const rows = await this.all<BdlGame>('/games', { 'dates[]': date });
    return rows.map((g) => {
      const home = g.home_team?.abbreviation ?? '';
      const away = g.visitor_team?.abbreviation ?? '';
      if (g.home_team) this.teamAbbr.set(g.home_team.id, home);
      if (g.visitor_team) this.teamAbbr.set(g.visitor_team.id, away);
      return {
        providerId: `NBA:${g.id}`,
        sport,
        gameDate: g.date.slice(0, 10),
        startsAt: g.datetime ?? null,
        status: gameStatus(g),
        label: `${away} @ ${home}`,
      };
    });
  }

  async gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]> {
    if (sport !== 'NBA') return [];
    const rows = await this.all<BdlStat>('/stats', { 'dates[]': date });
    return rows.map((s) => ({
      providerPlayerId: `NBA:${s.player.id}`,
      gameId: `NBA:${s.game.id}`,
      gameDate: s.game.date.slice(0, 10),
      stats: nbaStatLine(s),
      player: this.player({ ...s.player, team: s.team }),
    }));
  }

  private player(p: BdlPlayer): ProviderPlayer {
    const team = p.team?.abbreviation ?? (p.team_id ? this.teamAbbr.get(p.team_id) : undefined) ?? null;
    return {
      providerId: `NBA:${p.id}`,
      sport: 'NBA',
      fullName: `${p.first_name} ${p.last_name}`.trim(),
      proTeam: team,
      positions: p.position ? p.position.split('-').map((x) => x.trim()).filter(Boolean) : [],
      injuryStatus: null,
    };
  }

  /** Follows next_cursor through every page, backing off on rate limits. */
  private async all<T>(path: string, params: Record<string, string>): Promise<T[]> {
    const out: T[] = [];
    let cursor: number | undefined;
    for (let page = 0; page < 200; page++) {
      const qs = new URLSearchParams({ ...params, per_page: '100' });
      if (cursor !== undefined) qs.set('cursor', String(cursor));
      const body = await this.get<Page<T>>(`${path}?${qs}`);
      out.push(...body.data);
      const next = body.meta?.next_cursor;
      if (next === undefined || next === null || body.data.length === 0) break;
      cursor = next;
    }
    return out;
  }

  private async get<T>(pathAndQuery: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await this.fetchImpl(`${BASE}${pathAndQuery}`, { headers: { Authorization: this.apiKey } });
      if (res.status === 429 && attempt < 4) {
        await this.sleep(Number(res.headers.get('retry-after') ?? 0) * 1000 || 15_000);
        continue;
      }
      if (res.status === 401) {
        throw new Error('balldontlie rejected the API key (401). Check STATS_API_KEY and that the plan includes NBA stats (ALL-STAR or higher).');
      }
      if (!res.ok) throw new Error(`balldontlie ${pathAndQuery.split('?')[0]} failed: HTTP ${res.status}`);
      return (await res.json()) as T;
    }
  }
}

function gameStatus(g: BdlGame): GameStatus {
  switch (g.status_state) {
    case 'final': return 'final';
    case 'in_progress': return 'in_progress';
    case 'postponed': case 'canceled': case 'suspended': case 'abandoned': return 'postponed';
    case 'scheduled': case 'delayed': return 'scheduled';
  }
  if (g.status === 'Final') return 'final';
  if (/qtr|half|ot/i.test(g.status)) return 'in_progress';
  return 'scheduled';
}

/** Maps a balldontlie box-score row to our NBA stat names (see DEFAULT_SPORTS.NBA.scoring). */
export function nbaStatLine(s: Pick<BdlStat, 'min' | 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'turnover' | 'fg3m'>): StatLine {
  return {
    minutes: parseMinutes(s.min),
    points: s.pts ?? 0,
    rebounds: s.reb ?? 0,
    assists: s.ast ?? 0,
    steals: s.stl ?? 0,
    blocks: s.blk ?? 0,
    turnovers: s.turnover ?? 0,
    threes: s.fg3m ?? 0,
  };
}

function parseMinutes(min: string | null): number {
  if (!min) return 0;
  const [m, sec] = min.split(':');
  return Math.round((Number(m) || 0) + (Number(sec) || 0) / 60);
}
