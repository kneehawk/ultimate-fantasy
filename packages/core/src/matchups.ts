export interface Matchup {
  week: number;
  home: string;
  away: string;
}

/**
 * Round-robin schedule (circle method) repeated to fill `weeks` weeks. With an
 * odd team count one team has a bye each week (no matchup is emitted for it).
 */
export function roundRobinSchedule(teamIds: string[], weeks: number, firstWeek = 1): Matchup[] {
  const teams = teamIds.length % 2 === 0 ? [...teamIds] : [...teamIds, 'BYE'];
  const n = teams.length;
  const rounds: [string, string][][] = [];
  const rot = teams.slice(1);
  for (let r = 0; r < n - 1; r++) {
    const order = [teams[0]!, ...rot];
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = order[i]!;
      const b = order[n - 1 - i]!;
      pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    rot.unshift(rot.pop()!);
  }
  const out: Matchup[] = [];
  for (let w = 0; w < weeks; w++) {
    for (const [home, away] of rounds[w % rounds.length]!) {
      if (home !== 'BYE' && away !== 'BYE') out.push({ week: firstWeek + w, home, away });
    }
  }
  return out;
}

export interface StandingRow {
  teamId: string;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
}

/**
 * Head-to-head standings. Sorted by win percentage (ties count half), then by
 * total points for, which is the league's tiebreaker.
 */
export function standings(
  teamIds: string[],
  matchups: Matchup[],
  scoresByWeek: Record<number, Record<string, number>>,
): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    teamIds.map((id) => [id, { teamId: id, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 }]),
  );
  for (const m of matchups) {
    const week = scoresByWeek[m.week];
    if (!week) continue;
    const h = week[m.home];
    const a = week[m.away];
    if (h === undefined || a === undefined) continue;
    const home = rows.get(m.home)!;
    const away = rows.get(m.away)!;
    home.pointsFor += h; home.pointsAgainst += a;
    away.pointsFor += a; away.pointsAgainst += h;
    if (h > a) { home.wins++; away.losses++; }
    else if (a > h) { away.wins++; home.losses++; }
    else { home.ties++; away.ties++; }
  }
  const pct = (r: StandingRow) => {
    const g = r.wins + r.losses + r.ties;
    return g === 0 ? 0 : (r.wins + r.ties / 2) / g;
  };
  return [...rows.values()]
    .map((r) => ({ ...r, pointsFor: round2(r.pointsFor), pointsAgainst: round2(r.pointsAgainst) }))
    .sort((x, y) => pct(y) - pct(x) || y.pointsFor - x.pointsFor);
}

const round2 = (n: number) => Math.round(n * 100) / 100;
