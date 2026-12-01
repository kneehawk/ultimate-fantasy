import { seasonWeeks } from './calendar';
import { roundRobinSchedule, standings, type StandingRow } from './matchups';
import { standardLeague } from './presets';
import { weeklyTeamScores, type SportTotals } from './scoring';

/** Made-up raw totals for a 4-team league's first three weeks (NFL only, then NFL + NHL). */
const RAW: Record<number, Record<string, SportTotals>> = {
  1: { Hawks: { NFL: 112 }, Bears: { NFL: 98 }, Owls: { NFL: 131 }, Foxes: { NFL: 87 } },
  2: { Hawks: { NFL: 104 }, Bears: { NFL: 120 }, Owls: { NFL: 95 }, Foxes: { NFL: 101 } },
  6: {
    Hawks: { NFL: 99, NHL: 41 }, Bears: { NFL: 88, NHL: 55 },
    Owls: { NFL: 125, NHL: 30 }, Foxes: { NFL: 110, NHL: 47 },
  },
};

export interface DemoLeague {
  name: string;
  weekCount: number;
  firstHalfWeeks: number;
  standings: StandingRow[];
}

/** A small sample league so the apps have something to show before real data. */
export function demoLeague(): DemoLeague {
  const settings = standardLeague('Demo League', 2027, 4);
  const weeks = seasonWeeks(settings);
  const teams = Object.keys(RAW[1]!);
  const weekNumbers = Object.keys(RAW).map(Number);
  const schedule = roundRobinSchedule(teams, Math.max(...weekNumbers));
  const scores = Object.fromEntries(weekNumbers.map((w) => [w, weeklyTeamScores(RAW[w]!, settings)]));
  return {
    name: settings.name,
    weekCount: weeks.length,
    firstHalfWeeks: weeks.filter((w) => w.half === 1).length,
    standings: standings(teams, schedule.filter((m) => m.week in scores), scores),
  };
}
