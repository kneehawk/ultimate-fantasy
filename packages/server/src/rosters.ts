import { and, asc, eq, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { addDays, canFillSlot, easternDate, slotList, type Sport } from '@uf/core';
import { drafts, games, leagues, players, rosterSpots, teams, type Db } from '@uf/db';
import { UserError, assert } from './errors';
import type { SessionUser } from './auth';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Conn = Db | Tx;

/**
 * Daily lineup lock. Changes apply to today until the first game of the day
 * (US Eastern) starts; after that they apply from tomorrow.
 */
export async function lineupLock(db: Conn, sport: Sport, now = new Date()) {
  const today = easternDate(now);
  const todays = await db.select().from(games).where(and(eq(games.sport, sport), eq(games.gameDate, today)));
  const starts = todays.map((g) => g.startsAt).filter((d): d is Date => !!d).sort((a, b) => +a - +b);
  const firstStart = starts[0] ?? null;
  const locked = todays.some((g) => g.status === 'in_progress' || g.status === 'final') || (!!firstStart && now >= firstStart);
  return { today, locked, firstStart, effectiveDate: locked ? addDays(today, 1) : today };
}

/** A team's current roster (the lineup that applies from the next unlocked day on). */
export async function currentRoster(db: Conn, teamId: string) {
  return db
    .select({
      spotId: rosterSpots.id,
      playerId: players.id,
      fullName: players.fullName,
      proTeam: players.proTeam,
      positions: players.positions,
      injuryStatus: players.injuryStatus,
      slot: rosterSpots.slot,
      fromDate: rosterSpots.fromDate,
    })
    .from(rosterSpots)
    .innerJoin(players, eq(players.id, rosterSpots.playerId))
    .where(and(eq(rosterSpots.teamId, teamId), isNull(rosterSpots.toDate)))
    .orderBy(asc(rosterSpots.fromDate), asc(players.fullName));
}

async function ownedTeam(db: Conn, user: SessionUser, teamId: string) {
  const team = await db.query.teams.findFirst({ where: eq(teams.id, teamId) });
  if (!team) throw new UserError('Team not found.');
  if (team.ownerId !== user.id) throw new UserError('You can only change your own team.');
  const league = (await db.query.leagues.findFirst({ where: eq(leagues.id, team.leagueId) }))!;
  return { team, league };
}

/** Moves a held player to a new slot from `from` on, keeping history for earlier days. */
async function moveSpot(tx: Tx, spot: { id: string; fromDate: string; leagueId: string; teamId: string; playerId: string; sport: Sport }, slot: string, from: string) {
  if (spot.fromDate >= from) {
    await tx.update(rosterSpots).set({ slot }).where(eq(rosterSpots.id, spot.id));
  } else {
    await tx.update(rosterSpots).set({ toDate: from }).where(eq(rosterSpots.id, spot.id));
    await tx.insert(rosterSpots).values({ leagueId: spot.leagueId, teamId: spot.teamId, playerId: spot.playerId, sport: spot.sport, slot, fromDate: from });
  }
}

async function releaseSpot(tx: Tx, spot: { id: string; fromDate: string }, from: string) {
  if (spot.fromDate >= from) await tx.delete(rosterSpots).where(eq(rosterSpots.id, spot.id));
  else await tx.update(rosterSpots).set({ toDate: from }).where(eq(rosterSpots.id, spot.id));
}

/** Sets the whole lineup. `slots` maps every rostered player id to a slot code or 'BN'. */
export async function setLineup(db: Db, user: SessionUser, teamId: string, slots: Record<string, string>, now = new Date()) {
  const { league } = await ownedTeam(db, user, teamId);
  const sport = 'NBA' as Sport;
  const cfg = league.settings.sports[sport].roster;
  const roster = await currentRoster(db, teamId);
  const allowed = new Map<string, number>(Object.entries(cfg.starters));
  const used = new Map<string, number>();
  for (const p of roster) {
    const slot = slots[p.playerId] ?? p.slot;
    if (slot !== 'BN') {
      assert(allowed.has(slot), `${slot} isn’t a lineup slot in this league.`);
      assert(canFillSlot(sport, slot, p.positions), `${p.fullName} can’t play ${slot}.`);
      used.set(slot, (used.get(slot) ?? 0) + 1);
      assert(used.get(slot)! <= allowed.get(slot)!, `Too many players at ${slot}.`);
    }
  }
  const { effectiveDate } = await lineupLock(db, sport, now);
  const from = maxDate(effectiveDate, league.settings.seasonStart);
  await db.transaction(async (tx) => {
    for (const p of roster) {
      const slot = slots[p.playerId] ?? p.slot;
      if (slot === p.slot) continue;
      await moveSpot(tx, { id: p.spotId, fromDate: p.fromDate, leagueId: league.id, teamId, playerId: p.playerId, sport }, slot, from);
    }
  });
  return { effectiveDate: from };
}

/** Adds a free agent to the bench, optionally dropping a player to make room. */
export async function addDropPlayer(
  db: Db,
  user: SessionUser,
  teamId: string,
  input: { addPlayerId: string; dropPlayerId?: string | null },
  now = new Date(),
) {
  const { league } = await ownedTeam(db, user, teamId);
  const sport = 'NBA' as Sport;
  const draft = await db.query.drafts.findFirst({ where: eq(drafts.leagueId, league.id) });
  assert(draft?.status === 'complete', 'Free agents open after the draft.');
  const add = await db.query.players.findFirst({ where: eq(players.id, input.addPlayerId) });
  assert(add && add.sport === sport, 'Player not found.');
  const cfg = league.settings.sports[sport].roster;
  const capacity = slotList(cfg.starters).length + cfg.bench;
  const { effectiveDate } = await lineupLock(db, sport, now);
  const from = maxDate(effectiveDate, league.settings.seasonStart);

  await db.transaction(async (tx) => {
    // Lock this league's roster rows so two teams can't claim the same player at once.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${league.id}))`);
    const taken = await tx
      .select({ id: rosterSpots.id })
      .from(rosterSpots)
      .where(and(eq(rosterSpots.leagueId, league.id), eq(rosterSpots.playerId, add.id), or(isNull(rosterSpots.toDate), gte(rosterSpots.toDate, addDays(from, 1)))));
    assert(taken.length === 0, `${add.fullName} is already on a team.`);
    const roster = await currentRoster(tx, teamId);
    let size = roster.length;
    if (input.dropPlayerId) {
      const drop = roster.find((p) => p.playerId === input.dropPlayerId);
      assert(drop, 'That player isn’t on your team.');
      await releaseSpot(tx, { id: drop.spotId, fromDate: drop.fromDate }, from);
      size--;
    }
    assert(size < capacity, `Your roster is full (${capacity} players). Choose someone to drop.`);
    await tx.insert(rosterSpots).values({ leagueId: league.id, teamId, playerId: add.id, sport, slot: 'BN', fromDate: from });
  });
  return { effectiveDate: from };
}

export async function dropPlayer(db: Db, user: SessionUser, teamId: string, playerId: string, now = new Date()) {
  const { league } = await ownedTeam(db, user, teamId);
  const { effectiveDate } = await lineupLock(db, 'NBA', now);
  const from = maxDate(effectiveDate, league.settings.seasonStart);
  const roster = await currentRoster(db, teamId);
  const drop = roster.find((p) => p.playerId === playerId);
  assert(drop, 'That player isn’t on your team.');
  await db.transaction((tx) => releaseSpot(tx, { id: drop.spotId, fromDate: drop.fromDate }, from));
  return { effectiveDate: from };
}

/** Starters (not BN/IR) each team had on each date in [start, end]. */
export async function startersBetween(db: Conn, leagueId: string, start: string, end: string) {
  return db
    .select({ teamId: rosterSpots.teamId, playerId: rosterSpots.playerId, slot: rosterSpots.slot, fromDate: rosterSpots.fromDate, toDate: rosterSpots.toDate })
    .from(rosterSpots)
    .where(and(
      eq(rosterSpots.leagueId, leagueId),
      lt(rosterSpots.fromDate, addDays(end, 1)),
      or(isNull(rosterSpots.toDate), gte(rosterSpots.toDate, addDays(start, 1))),
      sql`${rosterSpots.slot} not in ('BN', 'IR')`,
    ));
}

const maxDate = (a: string, b: string) => (a > b ? a : b);
