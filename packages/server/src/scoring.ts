import { and, asc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm';
import {
  easternDate, enabledSports, seasonWeeks, standings, weeklyTeamScores, type LeagueSettings, type ScoringWeek, type Sport,
  type SportTotals,
} from '@uf/core';
import { games, matchups, playerGameStats, players, rosterSpots, type Db } from '@uf/db';
import { pointsSql } from './players';

/**
 * Fantasy points each started player scored per day in [start, end] for one
 * sport. A stat line counts for the team whose lineup had the player in a
 * starting slot on that game date.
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
      eq(rosterSpots.sport, sport),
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

export interface WeekResult {
  week: ScoringWeek;
  /** The team's weekly score: raw points in a one-sport league, normalized across sports otherwise. */
  score: Record<string, number>;
  /** Raw fantasy points per team per sport that had games this week. */
  sportTotals: Record<string, SportTotals>;
  /** Raw fantasy points per team per player. */
  byPlayer: Record<string, Record<string, number>>;
  /** Sports with pro games this week; only these count toward the score. */
  activeSports: Sport[];
}

/**
 * Scores several weeks at once with a couple of queries per sport. A sport
 * counts in a week only once it has been drafted and only if its pros played
 * that week, so an off-season sport (WNBA in winter) drops out and the others
 * are reweighted, as the core scoring does.
 */
export async function scoreWeeks(db: Db, leagueId: string, settings: LeagueSettings, teamIds: string[], weeks: ScoringWeek[]): Promise<WeekResult[]> {
  if (weeks.length === 0) return [];
  const start = weeks[0]!.start;
  const end = weeks.at(-1)!.end;
  const sports = enabledSports(settings);
  const rowsBySport = new Map<Sport, Awaited<ReturnType<typeof starterPoints>>>();
  const gameDays = new Map<Sport, string[]>();
  // A sport joins the league's scoring from the day its drafted rosters take effect.
  const firstRostered = new Map(
    (await db
      .select({ sport: rosterSpots.sport, from: sql<string>`min(${rosterSpots.fromDate})` })
      .from(rosterSpots)
      .where(eq(rosterSpots.leagueId, leagueId))
      .groupBy(rosterSpots.sport)).map((r) => [r.sport, r.from]),
  );
  for (const sport of sports) {
    rowsBySport.set(sport, await starterPoints(db, leagueId, settings, sport, start, end));
    const days = await db
      .selectDistinct({ d: games.gameDate })
      .from(games)
      .where(and(eq(games.sport, sport), gte(games.gameDate, start), lte(games.gameDate, end), ne(games.status, 'postponed')));
    gameDays.set(sport, days.map((x) => x.d));
  }
  return weeks.map((week) => {
    const activeSports = sports.filter((s) => {
      const from = firstRostered.get(s);
      return !!from && from <= week.end && gameDays.get(s)!.some((d) => d >= week.start && d <= week.end && d >= from);
    });
    const sportTotals: Record<string, SportTotals> = Object.fromEntries(
      teamIds.map((t) => [t, Object.fromEntries(activeSports.map((s) => [s, 0]))]),
    );
    const byPlayer: Record<string, Record<string, number>> = Object.fromEntries(teamIds.map((t) => [t, {}]));
    for (const sport of activeSports) {
      for (const r of rowsBySport.get(sport)!) {
        if (r.gameDate < week.start || r.gameDate > week.end || !sportTotals[r.teamId]) continue;
        sportTotals[r.teamId]![sport] = (sportTotals[r.teamId]![sport] ?? 0) + r.points;
        byPlayer[r.teamId]![r.playerId] = (byPlayer[r.teamId]![r.playerId] ?? 0) + r.points;
      }
    }
    for (const t of teamIds) {
      for (const s of activeSports) sportTotals[t]![s] = round2(sportTotals[t]![s]!);
      for (const p of Object.keys(byPlayer[t]!)) byPlayer[t]![p] = round2(byPlayer[t]![p]!);
    }
    const score = activeSports.length
      ? weeklyTeamScores(sportTotals, settings)
      : Object.fromEntries(teamIds.map((t) => [t, 0]));
    return { week, score, sportTotals, byPlayer, activeSports };
  });
}

export async function weekScores(db: Db, leagueId: string, settings: LeagueSettings, teamIds: string[], week: ScoringWeek) {
  return (await scoreWeeks(db, leagueId, settings, teamIds, [week]))[0]!;
}

/** The league's schedule, standings from completed weeks, and the current week. */
export async function leagueTable(db: Db, leagueId: string, settings: LeagueSettings, teamIds: string[], now = new Date()) {
  const today = easternDate(now);
  const weeks = seasonWeeks(settings);
  const schedule = await db.select().from(matchups).where(eq(matchups.leagueId, leagueId)).orderBy(asc(matchups.week));
  const games = schedule.map((m) => ({ week: m.week, home: m.homeTeamId, away: m.awayTeamId }));
  const done = await scoreWeeks(db, leagueId, settings, teamIds, weeks.filter((w) => w.end < today));
  const scoresByWeek: Record<number, Record<string, number>> = {};
  // A week where no sport played (e.g. the All-Star break overlap) isn't a game.
  for (const r of done) if (r.activeSports.length) scoresByWeek[r.week.number] = r.score;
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
