import { describe, expect, it } from 'vitest';
import {
  activeSports, draftRounds, fantasyPoints, roundRobinSchedule, seasonWeeks, snakeOrder,
  standardLeague, standings, weeklyTeamScores,
} from '../src/index';

const league = standardLeague('Test', 2027);

describe('seasonWeeks', () => {
  const weeks = seasonWeeks(league);
  it('starts Sep 1 and ends on the last MLB day', () => {
    expect(weeks[0]!.start).toBe('2027-09-01');
    expect(weeks.at(-1)!.end).toBe('2028-09-26');
  });
  it('runs weeks Monday to Sunday after the first', () => {
    expect(weeks[0]!.end).toBe('2027-09-05'); // Sep 1 2027 is a Wednesday
    expect(weeks[1]!.start).toBe('2027-09-06');
    expect(weeks[1]!.end).toBe('2027-09-12');
  });
  it('splits into two halves at secondHalfStart with no gaps', () => {
    const firstOfHalf2 = weeks.find((w) => w.half === 2)!;
    expect(firstOfHalf2.start).toBe('2028-04-19');
    for (let i = 1; i < weeks.length; i++) {
      const prevEnd = Date.parse(weeks[i - 1]!.end);
      expect(Date.parse(weeks[i]!.start) - prevEnd).toBe(86_400_000);
    }
  });
});

describe('activeSports', () => {
  const windows = [
    { sport: 'NFL' as const, start: '2027-09-09', end: '2028-01-09' },
    { sport: 'MLB' as const, start: '2028-03-26', end: '2028-09-26' },
  ];
  it('includes only sports whose season overlaps the week', () => {
    expect(activeSports({ start: '2027-09-06', end: '2027-09-12' }, windows)).toEqual(['NFL']);
    expect(activeSports({ start: '2028-06-05', end: '2028-06-11' }, windows)).toEqual(['MLB']);
  });
});

describe('fantasyPoints', () => {
  it('applies rules and ignores unknown stats', () => {
    expect(fantasyPoints({ points: 20, rebounds: 10, assists: 4, unknown: 99 }, league.sports.NBA.scoring)).toBe(38);
  });
});

describe('weeklyTeamScores', () => {
  it('makes the best week in one sport worth the same as the best in another', () => {
    // NHL totals are small, MLB totals are big; raw points would favour b.
    const s = weeklyTeamScores({ a: { NHL: 50, MLB: 100 }, b: { NHL: 30, MLB: 200 } }, league);
    expect(s.a).toBe(100);
    expect(s.b).toBe(100);
  });
  it('rescales when only one sport is active', () => {
    const s = weeklyTeamScores({ a: { MLB: 80 }, b: { MLB: 40 } }, league);
    expect(s.a).toBe(115);
    expect(s.b).toBe(85);
  });
  it('supports raw multipliers', () => {
    const settings = { ...league, normalization: 'multiplier' as const };
    expect(weeklyTeamScores({ a: { NBA: 100, NHL: 50 } }, settings).a).toBe(150);
  });
});

describe('roundRobinSchedule', () => {
  it('pairs every team once per week and covers all opponents', () => {
    const teams = ['a', 'b', 'c', 'd'];
    const m = roundRobinSchedule(teams, 3);
    expect(m).toHaveLength(6);
    for (const w of [1, 2, 3]) {
      const playing = m.filter((x) => x.week === w).flatMap((x) => [x.home, x.away]);
      expect(new Set(playing).size).toBe(4);
    }
    const pairs = new Set(m.map((x) => [x.home, x.away].sort().join('-')));
    expect(pairs.size).toBe(6);
  });
  it('gives a bye with an odd team count', () => {
    const m = roundRobinSchedule(['a', 'b', 'c'], 1);
    expect(m).toHaveLength(1);
  });
});

describe('standings', () => {
  it('sorts by record, then total points as tiebreaker', () => {
    const matchups = [
      { week: 1, home: 'a', away: 'b' },
      { week: 1, home: 'c', away: 'd' },
    ];
    const rows = standings(['a', 'b', 'c', 'd'], matchups, { 1: { a: 110, b: 90, c: 105, d: 104 } });
    expect(rows.map((r) => r.teamId)).toEqual(['a', 'c', 'd', 'b']);
    expect(rows[0]).toMatchObject({ wins: 1, losses: 0 });
  });
});

describe('draft', () => {
  it('counts rounds from roster slots', () => {
    expect(draftRounds(league.sports.NFL.roster)).toBe(12);
  });
  it('snakes the order', () => {
    const p = snakeOrder(['a', 'b', 'c'], 2);
    expect(p.map((x) => x.teamId)).toEqual(['a', 'b', 'c', 'c', 'b', 'a']);
    expect(p[3]).toMatchObject({ overall: 4, round: 2, pickInRound: 1 });
  });
});
