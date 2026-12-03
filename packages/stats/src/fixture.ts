import { easternDate, type Sport, type SportWindow, type StatLine } from '@uf/core';
import type { ProviderGame, ProviderGameStats, ProviderPlayer, StatsProvider } from './provider';
import { inSeason, SEASON_WINDOWS } from './windows';

const FIRST = ['Marcus', 'Jalen', 'Devin', 'Tyrese', 'Andre', 'Caleb', 'Mason', 'Isaiah', 'Rafael', 'Nikolai', 'Theo', 'Darius', 'Owen', 'Malik', 'Elias', 'Quentin'];
const FIRST_W = ['Aaliyah', 'Brooke', 'Camila', 'Dana', 'Esme', 'Freya', 'Gianna', 'Harper', 'Imani', 'Jada', 'Keira', 'Lena'];
const LAST = ['Hartley', 'Okafor', 'Brennan', 'Vasquez', 'Lindqvist', 'Moreau', 'Achebe', 'Tanaka', 'Whitfield', 'Castellano', 'Dubois', 'Kowalski', 'Ferreira', 'Holloway', 'Nakamura'];

interface FixtureSport {
  teams: string[];
  positions: string[];
  first: string[];
  line: (r: () => number, talent: number, positions: string[]) => StatLine;
}

const hoops = (r: () => number, t: number, pos: string[]): StatLine => {
  const big = pos.includes('C');
  const stat = (base: number) => Math.max(0, Math.round(base * t * (0.4 + r() * 1.2)));
  return {
    minutes: Math.round(18 + t * 14 * r()),
    points: stat(15), rebounds: stat(big ? 9 : 4), assists: stat(big ? 2 : 4), steals: stat(0.9),
    blocks: stat(big ? 1.4 : 0.4), turnovers: stat(1.8), threes: stat(big ? 0.4 : 1.8),
  };
};

const SPORTS: Partial<Record<Sport, FixtureSport>> = {
  NBA: {
    teams: ['ANC', 'BAL', 'CIN', 'DSM', 'ELP', 'FRS', 'GRR', 'HNL', 'IND', 'JAX', 'KCM', 'LVS', 'MSN', 'NSH', 'OMA', 'PDX'],
    positions: ['G', 'G', 'G-F', 'F', 'F', 'F-C', 'C', 'G'],
    first: FIRST,
    line: hoops,
  },
  WNBA: {
    teams: ['AUS', 'BOI', 'CLT', 'DEN', 'MEM', 'NOR', 'RAL', 'SLC'],
    positions: ['G', 'G', 'G-F', 'F', 'F', 'F-C', 'C', 'G'],
    first: FIRST_W,
    line: hoops,
  },
  NHL: {
    teams: ['ALB', 'BOZ', 'CHA', 'DUL', 'EUG', 'FAR', 'GLF', 'HFD', 'KNX', 'LIN', 'MOB', 'NFK', 'OKC', 'PRO', 'QBC', 'REN'],
    positions: ['C', 'C', 'LW', 'LW', 'RW', 'RW', 'D', 'D', 'D', 'D', 'G', 'G'],
    first: FIRST,
    line: (r, t, pos): StatLine => {
      if (pos.includes('G')) {
        const sa = Math.round(22 + r() * 16);
        const ga = Math.round(r() * 5 / t);
        const won = r() < 0.5 * t ? 1 : 0;
        return { minutes: 60, saves: Math.max(0, sa - ga), goalsAgainst: ga, goalieWins: won, shutouts: won && ga === 0 ? 1 : 0 };
      }
      const d = pos.includes('D');
      const stat = (base: number) => Math.max(0, Math.round(base * t * r() * 1.6));
      return {
        minutes: Math.round((d ? 20 : 15) + t * 4 * r()),
        goals: stat(d ? 0.1 : 0.4), assists: stat(d ? 0.4 : 0.5), shotsOnGoal: stat(d ? 1.8 : 2.6),
        blocks: stat(d ? 1.6 : 0.5), plusMinus: Math.round((r() - 0.5) * 3),
      };
    },
  },
};

/** Small deterministic PRNG so fixture stats are stable across runs. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const TIP = 'T23:30:00Z';

/**
 * Offline feed with made-up players and stats for NBA, WNBA and NHL, so the
 * app runs and can be tested without network access. Every team plays every
 * day in season, and days before "today" (US Eastern) are final.
 */
export class FixtureProvider implements StatsProvider {
  readonly name = 'fixture';
  private readonly rosters = new Map<Sport, (ProviderPlayer & { talent: number })[]>();

  constructor(private readonly now: () => Date = () => new Date()) {
    for (const [sport, cfg] of Object.entries(SPORTS) as [Sport, FixtureSport][]) {
      this.rosters.set(sport, cfg.teams.flatMap((team, t) =>
        cfg.positions.map((pos, i) => {
          const n = t * cfg.positions.length + i;
          return {
            providerId: `${sport}:fx${n}`,
            sport,
            fullName: `${cfg.first[n % cfg.first.length]} ${LAST[(n * 7 + hash(sport)) % LAST.length]}`,
            proTeam: team,
            positions: pos.split('-'),
            injuryStatus: null,
            talent: 0.5 + rng(n + hash(sport))() * 1.1,
          };
        }),
      ));
    }
  }

  async seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow> {
    const [start, end] = SEASON_WINDOWS[sport](seasonYear);
    return { sport, start, end };
  }

  async players(sport: Sport): Promise<ProviderPlayer[]> {
    return (this.rosters.get(sport) ?? []).map(({ talent: _t, ...p }) => p);
  }

  async games(sport: Sport, date: string): Promise<ProviderGame[]> {
    const cfg = SPORTS[sport];
    if (!cfg || !inSeason(sport, date)) return [];
    const today = easternDate(this.now());
    const start = new Date(`${date}${TIP}`);
    const status = date < today ? 'final' : date > today ? 'scheduled' : this.now() >= start ? 'in_progress' : 'scheduled';
    const out: ProviderGame[] = [];
    for (let i = 0; i < cfg.teams.length; i += 2) {
      out.push({ providerId: `${sport}:fxg${date}-${i}`, sport, gameDate: date, startsAt: start.toISOString(), status, label: `${cfg.teams[i]} @ ${cfg.teams[i + 1]}` });
    }
    return out;
  }

  async gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]> {
    const cfg = SPORTS[sport];
    const today = easternDate(this.now());
    if (!cfg || !inSeason(sport, date) || date > today || (date === today && this.now() < new Date(`${date}${TIP}`))) return [];
    return (this.rosters.get(sport) ?? []).map((p): ProviderGameStats => ({
      providerPlayerId: p.providerId,
      gameId: `${sport}:fxg${date}-${Math.floor(cfg.teams.indexOf(p.proTeam!) / 2) * 2}`,
      gameDate: date,
      stats: cfg.line(rng(hash(`${p.providerId}${date}`)), p.talent, p.positions),
      player: { providerId: p.providerId, sport, fullName: p.fullName, proTeam: p.proTeam, positions: p.positions, injuryStatus: null },
    }));
  }
}
