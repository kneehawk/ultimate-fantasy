import { easternDate, type Sport, type SportWindow } from '@uf/core';
import type { ProviderGame, ProviderGameStats, ProviderPlayer, StatsProvider } from './provider';
import { SEASON_WINDOWS } from './windows';

const FIRST = ['Marcus', 'Jalen', 'Devin', 'Tyrese', 'Andre', 'Caleb', 'Mason', 'Isaiah', 'Rafael', 'Nikolai', 'Theo', 'Darius', 'Owen', 'Malik', 'Elias', 'Quentin'];
const LAST = ['Hartley', 'Okafor', 'Brennan', 'Vasquez', 'Lindqvist', 'Moreau', 'Achebe', 'Tanaka', 'Whitfield', 'Castellano', 'Dubois', 'Kowalski', 'Ferreira', 'Holloway', 'Nakamura'];
const TEAMS = ['ANC', 'BAL', 'CIN', 'DSM', 'ELP', 'FRS', 'GRR', 'HNL', 'IND', 'JAX', 'KCM', 'LVS', 'MSN', 'NSH', 'OMA', 'PDX'];
const POS = ['G', 'G', 'G-F', 'F', 'F', 'F-C', 'C', 'G'];

/** Small deterministic PRNG so fixture stats are stable across runs. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Offline NBA-like feed with made-up players and stats, so the app runs and
 * can be tested without an API key. Every team plays every day, and days
 * before "today" (US Eastern) are final.
 */
export class FixtureProvider implements StatsProvider {
  readonly name = 'fixture';
  private readonly roster: (ProviderPlayer & { talent: number })[];

  constructor(private readonly now: () => Date = () => new Date()) {
    this.roster = TEAMS.flatMap((team, t) =>
      POS.map((pos, i) => {
        const n = t * POS.length + i;
        return {
          providerId: `NBA:fx${n}`,
          sport: 'NBA' as Sport,
          fullName: `${FIRST[n % FIRST.length]} ${LAST[(n * 7) % LAST.length]}`,
          proTeam: team,
          positions: pos.split('-'),
          injuryStatus: null,
          talent: 0.5 + rng(n + 1)() * 1.1,
        };
      }),
    );
  }

  async seasonWindow(sport: Sport, seasonYear: number): Promise<SportWindow> {
    const [start, end] = SEASON_WINDOWS[sport](seasonYear);
    return { sport, start, end };
  }

  async players(sport: Sport): Promise<ProviderPlayer[]> {
    return sport === 'NBA' ? this.roster.map(({ talent: _t, ...p }) => p) : [];
  }

  async games(sport: Sport, date: string): Promise<ProviderGame[]> {
    if (sport !== 'NBA') return [];
    const today = easternDate(this.now());
    const start = new Date(`${date}T23:30:00Z`);
    const status = date < today ? 'final' : date > today ? 'scheduled' : this.now() >= start ? 'in_progress' : 'scheduled';
    const out: ProviderGame[] = [];
    for (let i = 0; i < TEAMS.length; i += 2) {
      out.push({
        providerId: `NBA:fxg${date}-${i}`,
        sport,
        gameDate: date,
        startsAt: start.toISOString(),
        status,
        label: `${TEAMS[i]} @ ${TEAMS[i + 1]}`,
      });
    }
    return out;
  }

  async gameStats(sport: Sport, date: string): Promise<ProviderGameStats[]> {
    const today = easternDate(this.now());
    if (sport !== 'NBA' || date > today || (date === today && this.now() < new Date(`${date}T23:30:00Z`))) return [];
    return this.roster.map((p): ProviderGameStats => {
      const r = rng(hash(`${p.providerId}${date}`));
      const t = p.talent;
      const big = p.positions.includes('C');
      const stat = (base: number) => Math.max(0, Math.round(base * t * (0.4 + r() * 1.2)));
      return {
        providerPlayerId: p.providerId,
        gameId: `NBA:fxg${date}-${Math.floor(TEAMS.indexOf(p.proTeam!) / 2) * 2}`,
        gameDate: date,
        stats: {
          minutes: Math.round(18 + t * 14 * r()),
          points: stat(15),
          rebounds: stat(big ? 9 : 4),
          assists: stat(big ? 2 : 4),
          steals: stat(0.9),
          blocks: stat(big ? 1.4 : 0.4),
          turnovers: stat(1.8),
          threes: stat(big ? 0.4 : 1.8),
        },
        player: { providerId: p.providerId, sport, fullName: p.fullName, proTeam: p.proTeam, positions: p.positions, injuryStatus: null },
      };
    });
  }
}
