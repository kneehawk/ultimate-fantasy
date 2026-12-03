import type { Sport, SportWindow, StatLine } from '@uf/core';
import type { GameStatus, ProviderGame, ProviderGameStats, ProviderPlayer, StatsProvider } from './provider';
import { SEASON_WINDOWS } from './windows';

/** The parts of ESPN's public site API responses that we read. */
interface EspnTeamRef { id: string; abbreviation: string }
interface EspnEvent {
  id: string;
  date: string;
  shortName: string;
  status: { type: { name: string; state: 'pre' | 'in' | 'post'; completed: boolean } };
}
interface EspnAthleteRow {
  athlete: { id: string; displayName: string; position?: { abbreviation?: string } };
  stats: string[];
  didNotPlay?: boolean;
}
interface EspnSummary {
  boxscore?: { players?: { team: EspnTeamRef; statistics: { keys: string[]; athletes: EspnAthleteRow[] }[] }[] };
}
interface EspnRosterAthlete {
  id: string; displayName: string; position?: { abbreviation?: string };
  injuries?: { status?: string }[];
}

const SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba';

/**
 * NBA adapter for ESPN's public site API (the JSON behind espn.com's
 * scoreboards). Free and keyless, but unofficial and undocumented, so it can
 * change without notice; balldontlie is the paid fallback. Requests go one at
 * a time with a short pause to stay polite.
 */
export class EspnProvider implements StatsProvider {
  readonly name = 'espn';

  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly pauseMs = 150,
  ) {}

  async seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow> {
    const [start, end] = SEASON_WINDOWS[sport](seasonYear);
    return { sport, start, end };
  }

  async players(sport: Sport): Promise<ProviderPlayer[]> {
    if (sport !== 'NBA') return [];
    const t = await this.get<{ sports: { leagues: { teams: { team: EspnTeamRef }[] }[] }[] }>(`${SITE}/teams`);
    const teams = t.sports[0]?.leagues[0]?.teams.map((x) => x.team) ?? [];
    const out: ProviderPlayer[] = [];
    for (const team of teams) {
      const r = await this.get<{ athletes: EspnRosterAthlete[] }>(`${SITE}/teams/${team.id}/roster`);
      for (const a of r.athletes ?? []) {
        out.push({
          providerId: `NBA:espn${a.id}`,
          sport: 'NBA',
          fullName: a.displayName,
          proTeam: team.abbreviation,
          positions: splitPos(a.position?.abbreviation),
          injuryStatus: a.injuries?.[0]?.status ?? null,
        });
      }
    }
    return out;
  }

  async games(sport: Sport, date: string): Promise<ProviderGame[]> {
    if (sport !== 'NBA') return [];
    return (await this.events(date)).map((e) => ({
      providerId: `NBA:espn${e.id}`,
      sport,
      gameDate: date,
      startsAt: e.date,
      status: gameStatus(e),
      label: e.shortName,
    }));
  }

  async gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]> {
    if (sport !== 'NBA') return [];
    const out: ProviderGameStats[] = [];
    for (const e of await this.events(date)) {
      if (e.status.type.state === 'pre') continue;
      const s = await this.get<EspnSummary>(`${SITE}/summary?event=${e.id}`);
      for (const side of s.boxscore?.players ?? []) {
        for (const table of side.statistics) {
          for (const row of table.athletes) {
            if (row.didNotPlay || row.stats.length === 0) continue;
            const providerId = `NBA:espn${row.athlete.id}`;
            out.push({
              providerPlayerId: providerId,
              gameId: `NBA:espn${e.id}`,
              gameDate: date,
              stats: nbaStatLineFromEspn(table.keys, row.stats),
              player: {
                providerId,
                sport: 'NBA',
                fullName: row.athlete.displayName,
                proTeam: side.team.abbreviation,
                positions: splitPos(row.athlete.position?.abbreviation),
                injuryStatus: null,
              },
            });
          }
        }
      }
    }
    return out;
  }

  private async events(date: string): Promise<EspnEvent[]> {
    const r = await this.get<{ events?: EspnEvent[] }>(`${SITE}/scoreboard?dates=${date.replaceAll('-', '')}`);
    return r.events ?? [];
  }

  private async get<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      if (this.pauseMs) await this.sleep(this.pauseMs);
      const res = await this.fetchImpl(url, { headers: { Accept: 'application/json' } });
      if ((res.status === 429 || res.status >= 500) && attempt < 3) {
        await this.sleep(2000 * (attempt + 1));
        continue;
      }
      if (!res.ok) throw new Error(`ESPN ${new URL(url).pathname} failed: HTTP ${res.status}`);
      return (await res.json()) as T;
    }
  }
}

const splitPos = (p?: string) => (p ? p.split(/[-/]/).map((x) => x.trim()).filter(Boolean) : []);

function gameStatus(e: EspnEvent): GameStatus {
  const { name, state } = e.status.type;
  if (/POSTPONED|CANCELED|CANCELLED|SUSPENDED|FORFEIT/.test(name)) return 'postponed';
  if (state === 'post') return 'final';
  if (state === 'in') return 'in_progress';
  return 'scheduled';
}

/** Maps an ESPN box-score row (values ordered by `keys`) to our NBA stat names. */
export function nbaStatLineFromEspn(keys: string[], values: string[]): StatLine {
  const v = (key: string) => {
    const raw = values[keys.indexOf(key)];
    return raw === undefined ? 0 : Number(raw.split('-')[0]) || 0;
  };
  return {
    minutes: v('minutes'),
    points: v('points'),
    rebounds: v('rebounds'),
    assists: v('assists'),
    steals: v('steals'),
    blocks: v('blocks'),
    turnovers: v('turnovers'),
    threes: v('threePointFieldGoalsMade-threePointFieldGoalsAttempted'),
  };
}
