import { and, eq, gte, isNull, sql, type SQL } from 'drizzle-orm';
import type { ScoringRules, Sport } from '@uf/core';
import { playerGameStats, players, rosterSpots, type Db } from '@uf/db';

/** SQL for one stat line's fantasy points under `rules`; stat names are bound as parameters. */
export function pointsSql(rules: ScoringRules): SQL<number> {
  const terms = Object.entries(rules).map(
    ([stat, w]) => sql`coalesce((${playerGameStats.stats}->>${stat})::numeric, 0) * ${w}::numeric`,
  );
  if (terms.length === 0) return sql<number>`0`;
  return sql<number>`(${sql.join(terms, sql` + `)})`;
}

export interface RankedPlayer {
  id: string;
  fullName: string;
  proTeam: string | null;
  positions: string[];
  injuryStatus: string | null;
  gamesPlayed: number;
  totalPoints: number;
  /** Fantasy points per game played this season; 0 with no games. */
  avgPoints: number;
  /** Fantasy team holding the player in this league, if any. */
  teamId: string | null;
}

/**
 * Every active player in a sport, ranked by fantasy points per game since
 * `since` under the league's scoring rules. This doubles as draft rankings.
 */
export async function rankPlayers(
  db: Db,
  opts: { sport: Sport; rules: ScoringRules; since: string; leagueId: string },
): Promise<RankedPlayer[]> {
  const pts = pointsSql(opts.rules);
  const rows = await db
    .select({
      id: players.id,
      fullName: players.fullName,
      proTeam: players.proTeam,
      positions: players.positions,
      injuryStatus: players.injuryStatus,
      gamesPlayed: sql<number>`count(${playerGameStats.gameId}) filter (where coalesce((${playerGameStats.stats}->>'minutes')::numeric, 1) > 0)`.mapWith(Number),
      totalPoints: sql<number>`coalesce(sum(${pts}), 0)`.mapWith(Number),
    })
    .from(players)
    .leftJoin(playerGameStats, and(eq(playerGameStats.playerId, players.id), gte(playerGameStats.gameDate, opts.since)))
    .where(and(eq(players.sport, opts.sport), eq(players.active, true)))
    .groupBy(players.id);

  const owned = await db
    .select({ playerId: rosterSpots.playerId, teamId: rosterSpots.teamId })
    .from(rosterSpots)
    .where(and(eq(rosterSpots.leagueId, opts.leagueId), isNull(rosterSpots.toDate)));
  const owner = new Map(owned.map((o) => [o.playerId, o.teamId]));

  return rows
    .map((r) => ({
      ...r,
      totalPoints: round1(r.totalPoints),
      avgPoints: r.gamesPlayed ? round1(r.totalPoints / r.gamesPlayed) : 0,
      teamId: owner.get(r.id) ?? null,
    }))
    .sort((a, b) => b.avgPoints - a.avgPoints || b.gamesPlayed - a.gamesPlayed || a.fullName.localeCompare(b.fullName));
}

const round1 = (n: number) => Math.round(n * 10) / 10;
