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
  competitions?: { competitors?: { winner?: boolean; team: { abbreviation: string } }[] }[];
}
interface EspnAthleteRow {
  athlete: { id: string; displayName: string; position?: { abbreviation?: string } };
  stats: string[];
  didNotPlay?: boolean;
}
interface EspnStatTable { name?: string; keys: string[]; athletes: EspnAthleteRow[] }
interface EspnSummary {
  boxscore?: { players?: { team: EspnTeamRef; statistics: EspnStatTable[] }[] };
}
interface EspnRosterAthlete {
  id: string; displayName: string; position?: { abbreviation?: string };
  injuries?: { status?: string }[];
}

const BASE = 'https://site.api.espn.com/apis/site/v2/sports';
/** ESPN's URL path per sport. Sports missing here aren't supported yet. */
const PATHS: Partial<Record<Sport, string>> = {
  NBA: 'basketball/nba',
  WNBA: 'basketball/wnba',
  NHL: 'hockey/nhl',
};

/**
 * Adapter for ESPN's public site API (the JSON behind espn.com's
 * scoreboards) for NBA, WNBA and NHL. Free and keyless, but unofficial and
 * undocumented, so it can change without notice; balldontlie is the paid NBA
 * fallback. Requests go one at a time with a short pause to stay polite.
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
    const path = PATHS[sport];
    if (!path) return [];
    const t = await this.get<{ sports: { leagues: { teams: { team: EspnTeamRef }[] }[] }[] }>(`${BASE}/${path}/teams`);
    const teams = t.sports[0]?.leagues[0]?.teams.map((x) => x.team) ?? [];
    const out: ProviderPlayer[] = [];
    for (const team of teams) {
      // Basketball rosters are a flat list; hockey groups athletes by position.
      const r = await this.get<{ athletes: (EspnRosterAthlete | { items: EspnRosterAthlete[] })[] }>(`${BASE}/${path}/teams/${team.id}/roster`);
      const athletes = (r.athletes ?? []).flatMap((a) => ('items' in a ? a.items : [a]));
      for (const a of athletes) {
        out.push({
          providerId: `${sport}:espn${a.id}`,
          sport,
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
    if (!PATHS[sport]) return [];
    return (await this.events(sport, date)).map((e) => ({
      providerId: `${sport}:espn${e.id}`,
      sport,
      gameDate: date,
      startsAt: e.date,
      status: gameStatus(e),
      label: e.shortName,
    }));
  }

  async gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]> {
    const path = PATHS[sport];
    if (!path) return [];
    const out: ProviderGameStats[] = [];
    for (const e of await this.events(sport, date)) {
      if (e.status.type.state === 'pre') continue;
      const s = await this.get<EspnSummary>(`${BASE}/${path}/summary?event=${e.id}`);
      const winners = new Set((e.competitions?.[0]?.competitors ?? []).filter((c) => c.winner).map((c) => c.team.abbreviation));
      for (const side of s.boxscore?.players ?? []) {
        const rows = side.statistics.flatMap((table) =>
          table.athletes
            .filter((row) => !row.didNotPlay && row.stats.length > 0)
            .map((row) => ({ row, line: statLine(sport, table, row.stats) })),
        );
        if (sport === 'NHL') creditGoalies(rows.map((r) => r.line), winners.has(side.team.abbreviation));
        for (const { row, line } of rows) {
          const providerId = `${sport}:espn${row.athlete.id}`;
          out.push({
            providerPlayerId: providerId,
            gameId: `${sport}:espn${e.id}`,
            gameDate: date,
            stats: line,
            player: {
              providerId,
              sport,
              fullName: row.athlete.displayName,
              proTeam: side.team.abbreviation,
              positions: splitPos(row.athlete.position?.abbreviation),
              injuryStatus: null,
            },
          });
        }
      }
    }
    return out;
  }

  private async events(sport: Sport, date: string): Promise<EspnEvent[]> {
    const r = await this.get<{ events?: EspnEvent[] }>(`${BASE}/${PATHS[sport]}/scoreboard?dates=${date.replaceAll('-', '')}`);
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

function statLine(sport: Sport, table: EspnStatTable, values: string[]): StatLine {
  if (sport === 'NHL') return table.name === 'goalies' ? nhlGoalieLine(table.keys, values) : nhlSkaterLine(table.keys, values);
  return nbaStatLineFromEspn(table.keys, values);
}

/**
 * ESPN hockey box scores have no goalie decisions. The win goes to the
 * winning team's goalie with the most ice time; a shutout needs a single
 * goalie who allowed nothing.
 */
function creditGoalies(lines: StatLine[], teamWon: boolean) {
  const goalies = lines.filter((l) => l.goalieMinutes !== undefined && l.goalieMinutes > 0);
  if (goalies.length === 0) return;
  const starter = goalies.reduce((a, b) => ((b.goalieMinutes ?? 0) > (a.goalieMinutes ?? 0) ? b : a));
  for (const g of goalies) {
    g.goalieWins = teamWon && g === starter ? 1 : 0;
    g.shutouts = teamWon && goalies.length === 1 && g.goalsAgainst === 0 ? 1 : 0;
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

const reader = (keys: string[], values: string[]) => (key: string) => {
  const raw = values[keys.indexOf(key)];
  if (raw === undefined) return 0;
  if (raw.includes(':')) {
    const [m, sec] = raw.split(':');
    return Math.round((Number(m) || 0) + (Number(sec) || 0) / 60);
  }
  return Number(raw.split('-')[0]) || 0;
};

/** Hockey skater row (forwards and defense). */
export function nhlSkaterLine(keys: string[], values: string[]): StatLine {
  const v = reader(keys, values);
  // "shotsTotal" is shots on goal; "shootoutGoals" and "shotsMissed" are separate.
  return {
    minutes: v('timeOnIce'),
    goals: v('goals'),
    assists: v('assists'),
    shotsOnGoal: v('shotsTotal'),
    blocks: v('blockedShots'),
    plusMinus: Number(values[keys.indexOf('plusMinus')] ?? 0) || 0,
  };
}

/** Hockey goalie row; wins and shutouts are filled in by creditGoalies. */
export function nhlGoalieLine(keys: string[], values: string[]): StatLine {
  const v = reader(keys, values);
  const minutes = v('timeOnIce');
  return { minutes, goalieMinutes: minutes, saves: v('saves'), goalsAgainst: v('goalsAgainst'), goalieWins: 0, shutouts: 0 };
}
