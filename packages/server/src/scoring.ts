import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  easternDate, seasonWeeks, standings, weeklyTeamScores, type LeagueSettings, type ScoringWeek, type Sport,
} from '@uf/core';
import { matchups, playerGameStats, players, rosterSpots, type Db } from '@uf/db';
import { pointsSql } from './players';

/**
 * Fantasy points each started player scored per day in [start, end]. A stat
 * line counts for the team whose lineup had the player in a starting slot on
 * that game date.
 */
export async function starterPoints(db: Db, leagueId: string, settings: LeagueSettings, sport: Sport, start: string, end: string) {
  const pts = pointsSql(settings.sports[sport].scoring);
  return db
    .select({
      teamId: rosterSpots.teamId,
      playerId: rosterSpots.playerId,
      gameDate: playerGameStats.gameDate,
      points: sql<number>`${pts}`.mapWith(Number),
    })
    .from(playerGameStats)
    .innerJoin(rosterSpots, and(
      eq(rosterSpots.playerId, playerGameStats.playerId),
      eq(rosterSpots.leagueId, leagueId),
      lte(rosterSpots.fromDate, playerGameStats.gameDate),
      sql`(${rosterSpots.toDate} is null or ${rosterSpots.toDate} > ${playerGameStats.gameDate})`,
      sql`${rosterSpots.slot} not in ('BN', 'IR')`,
    ))
    .where(and(gte(playerGameStats.gameDate, start), lte(playerGameStats.gameDate, end)));
}

export function weekFor(settings: LeagueSettings, date: string): ScoringWeek | undefined {
  const weeks = seasonWeeks(settings);
  return weeks.find((w) => w.start <= date && date <= w.end) ?? (date < settings.seasonStart ? weeks[0] : weeks.at(-1));
}

/** Per-team totals and per-player breakdown for one scoring week. */
export async function weekScores(db: Db, leagueId: string, settings: LeagueSettings, sport: Sport, week: ScoringWeek) {
  const rows = await starterPoints(db, leagueId, settings, sport, week.start, week.end);
  const byTeam: Record<string, number> = {};
  const byPlayer: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    byTeam[r.teamId] = (byTeam[r.teamId] ?? 0) + r.points;
    const team = (byPlayer[r.teamId] ??= {});
    team[r.playerId] = (team[r.playerId] ?? 0) + r.points;
  }
  return { byTeam: mapValues(byTeam, round2), byPlayer: mapValues(byPlayer, (m) => mapValues(m, round2)) };
}

/** The league's schedule, standings from completed weeks, and the current week. */
export async function leagueTable(db: Db, leagueId: string, settings: LeagueSettings, sport: Sport, teamIds: string[], now = new Date()) {
  const today = easternDate(now);
  const weeks = seasonWeeks(settings);
  const schedule = await db.select().from(matchups).where(eq(matchups.leagueId, leagueId)).orderBy(asc(matchups.week));
  const games = schedule.map((m) => ({ week: m.week, home: m.homeTeamId, away: m.awayTeamId }));
  const done = weeks.filter((w) => w.end < today);
  const scoresByWeek: Record<number, Record<string, number>> = {};
  if (done.length) {
    const rows = await starterPoints(db, leagueId, settings, sport, done[0]!.start, done.at(-1)!.end);
    for (const w of done) {
      const totals: Record<string, Partial<Record<Sport, number>>> = Object.fromEntries(teamIds.map((t) => [t, { [sport]: 0 }]));
      for (const r of rows) if (r.gameDate >= w.start && r.gameDate <= w.end) totals[r.teamId]![sport]! += r.points;
      scoresByWeek[w.number] = weeklyTeamScores(totals, settings);
    }
  }
  return {
    weeks,
    currentWeek: weekFor(settings, today) ?? null,
    schedule: games,
    standings: standings(teamIds, games, scoresByWeek),
    scoresByWeek,
  };
}

/** Recent game log for a set of players, newest first, with fantasy points. */
export async function recentGames(db: Db, settings: LeagueSettings, sport: Sport, playerIds: string[], since: string) {
  if (playerIds.length === 0) return [];
  const pts = pointsSql(settings.sports[sport].scoring);
  return db
    .select({
      playerId: playerGameStats.playerId,
      fullName: players.fullName,
      gameDate: playerGameStats.gameDate,
      stats: playerGameStats.stats,
      points: sql<number>`${pts}`.mapWith(Number),
    })
    .from(playerGameStats)
    .innerJoin(players, eq(players.id, playerGameStats.playerId))
    .where(and(inArray(playerGameStats.playerId, playerIds), gte(playerGameStats.gameDate, since)))
    .orderBy(sql`${playerGameStats.gameDate} desc`);
}

const round2 = (n: number) => Math.round(n * 100) / 100;
function mapValues<V, W>(o: Record<string, V>, f: (v: V) => W): Record<string, W> {
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
}
