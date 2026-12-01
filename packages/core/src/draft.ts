import type { RosterConfig } from './types';

export interface DraftPick {
  overall: number;
  round: number;
  pickInRound: number;
  teamId: string;
}

/** Rounds needed to fill every starting and bench slot for one sport. */
export function draftRounds(roster: RosterConfig): number {
  return Object.values(roster.starters).reduce((a, b) => a + b, 0) + roster.bench;
}

/** Snake order: round 1 goes in draft order, round 2 reversed, and so on. */
export function snakeOrder(teamIds: string[], rounds: number): DraftPick[] {
  const picks: DraftPick[] = [];
  for (let r = 0; r < rounds; r++) {
    const order = r % 2 === 0 ? teamIds : [...teamIds].reverse();
    order.forEach((teamId, i) =>
      picks.push({ overall: picks.length + 1, round: r + 1, pickInRound: i + 1, teamId }),
    );
  }
  return picks;
}
