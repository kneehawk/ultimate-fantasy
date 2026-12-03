import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { slotList, type Sport } from '@uf/core';
import { drafts, leagues, players, rosterSpots, teams, tradeItems, trades, type Db } from '@uf/db';
import { UserError, assert } from './errors';
import type { SessionUser } from './auth';
import { lineupLock, maxDate } from './rosters';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function teamOf(db: Db | Tx, user: SessionUser, leagueId: string) {
  const team = await db.query.teams.findFirst({ where: and(eq(teams.leagueId, leagueId), eq(teams.ownerId, user.id)) });
  if (!team) throw new UserError('You’re not in this league.');
  return team;
}

/** Current holder of each player in a league. */
async function holders(db: Db | Tx, leagueId: string, playerIds: string[]) {
  if (playerIds.length === 0) return new Map<string, { teamId: string; spotId: string; fromDate: string; sport: Sport }>();
  const rows = await db
    .select({ playerId: rosterSpots.playerId, teamId: rosterSpots.teamId, spotId: rosterSpots.id, fromDate: rosterSpots.fromDate, sport: rosterSpots.sport })
    .from(rosterSpots)
    .where(and(eq(rosterSpots.leagueId, leagueId), isNull(rosterSpots.toDate), inArray(rosterSpots.playerId, playerIds)));
  return new Map(rows.map((r) => [r.playerId, r]));
}

/**
 * Offers a trade. Each side can include players from any sport the league has
 * drafted, so cross-sport deals (an NBA star for two NHL players) work.
 */
export async function proposeTrade(
  db: Db,
  user: SessionUser,
  input: { leagueId: string; toTeamId: string; give: string[]; get: string[]; message?: string },
) {
  const mine = await teamOf(db, user, input.leagueId);
  const other = await db.query.teams.findFirst({ where: and(eq(teams.id, input.toTeamId), eq(teams.leagueId, input.leagueId)) });
  assert(other && other.id !== mine.id, 'Pick another team in this league to trade with.');
  const give = [...new Set(input.give)];
  const get = [...new Set(input.get)];
  assert(give.length + get.length > 0, 'Add at least one player to the trade.');
  assert(give.length > 0 && get.length > 0, 'A trade needs at least one player from each side.');
  const held = await holders(db, input.leagueId, [...give, ...get]);
  for (const id of give) assert(held.get(id)?.teamId === mine.id, 'One of the players you offered isn’t on your team any more.');
  for (const id of get) assert(held.get(id)?.teamId === other.id, `One of the players you asked for isn’t on ${other.name} any more.`);
  const message = input.message?.trim().slice(0, 280) || null;

  return db.transaction(async (tx) => {
    const [trade] = await tx.insert(trades).values({ leagueId: input.leagueId, proposerTeamId: mine.id, receiverTeamId: other.id, message }).returning();
    await tx.insert(tradeItems).values([
      ...give.map((playerId) => ({ tradeId: trade!.id, playerId, fromTeamId: mine.id })),
      ...get.map((playerId) => ({ tradeId: trade!.id, playerId, fromTeamId: other.id })),
    ]);
    return trade!;
  });
}

async function loadOpenTrade(tx: Tx, tradeId: string) {
  const [trade] = await tx.select().from(trades).where(eq(trades.id, tradeId)).for('update');
  if (!trade) throw new UserError('Trade not found.');
  assert(trade.status === 'proposed', `That trade was already ${trade.status}.`);
  return trade;
}

/** The receiving team accepts: players swap teams and land on each new team’s bench. */
export async function acceptTrade(db: Db, user: SessionUser, tradeId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    // Serialize roster changes in this league (same lock as add/drop).
    const t0 = await tx.query.trades.findFirst({ where: eq(trades.id, tradeId) });
    if (!t0) throw new UserError('Trade not found.');
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${t0.leagueId}))`);
    const trade = await loadOpenTrade(tx, tradeId);
    const receiver = await teamOf(tx, user, trade.leagueId);
    assert(receiver.id === trade.receiverTeamId, 'Only the team receiving the offer can accept it.');
    const league = (await tx.query.leagues.findFirst({ where: eq(leagues.id, trade.leagueId) }))!;
    const items = await tx.select().from(tradeItems).where(eq(tradeItems.tradeId, tradeId));
    const held = await holders(tx, trade.leagueId, items.map((i) => i.playerId));
    const names = new Map((await tx.select({ id: players.id, fullName: players.fullName }).from(players).where(inArray(players.id, items.map((i) => i.playerId)))).map((p) => [p.id, p.fullName]));

    const moved = items.find((i) => held.get(i.playerId)?.teamId !== i.fromTeamId);
    if (moved) {
      // Returned, not thrown, so the cancellation is saved.
      await tx.update(trades).set({ status: 'canceled', note: `${names.get(moved.playerId)} changed teams first.`, respondedAt: now }).where(eq(trades.id, tradeId));
      return { moved: 0, canceled: `${names.get(moved.playerId)} isn’t on the same team any more, so this trade was canceled.` };
    }

    // Each side must stay within its roster size in every sport involved.
    const sports = [...new Set(items.map((i) => held.get(i.playerId)!.sport))];
    for (const teamId of [trade.proposerTeamId, trade.receiverTeamId]) {
      for (const sport of sports) {
        const cfg = league.settings.sports[sport].roster;
        const capacity = slotList(cfg.starters).length + cfg.bench;
        const [{ n }] = await tx
          .select({ n: sql<number>`count(*)`.mapWith(Number) })
          .from(rosterSpots)
          .where(and(eq(rosterSpots.teamId, teamId), eq(rosterSpots.sport, sport), isNull(rosterSpots.toDate))) as [{ n: number }];
        const out = items.filter((i) => i.fromTeamId === teamId && held.get(i.playerId)!.sport === sport).length;
        const inn = items.filter((i) => i.fromTeamId !== teamId && held.get(i.playerId)!.sport === sport).length;
        if (n - out + inn > capacity) {
          const who = teamId === receiver.id ? 'You' : 'The other team';
          throw new UserError(`${who} would have ${n - out + inn} ${sport} players, over the ${capacity} limit. Drop someone first.`);
        }
      }
    }

    for (const sport of sports) {
      const draft = await tx.query.drafts.findFirst({ where: and(eq(drafts.leagueId, league.id), eq(drafts.sport, sport)) });
      assert(draft?.status === 'complete', `${sport} trades open after the ${sport} draft.`);
    }

    for (const item of items) {
      const spot = held.get(item.playerId)!;
      const from = maxDate((await lineupLock(tx, spot.sport, now)).effectiveDate, league.settings.seasonStart);
      const toTeam = item.fromTeamId === trade.proposerTeamId ? trade.receiverTeamId : trade.proposerTeamId;
      if (spot.fromDate >= from) await tx.delete(rosterSpots).where(eq(rosterSpots.id, spot.spotId));
      else await tx.update(rosterSpots).set({ toDate: from }).where(eq(rosterSpots.id, spot.spotId));
      await tx.insert(rosterSpots).values({ leagueId: league.id, teamId: toTeam, playerId: item.playerId, sport: spot.sport, slot: 'BN', fromDate: from });
    }
    await tx.update(trades).set({ status: 'accepted', respondedAt: now }).where(eq(trades.id, tradeId));

    // Other open offers that include any of these players can no longer happen.
    const stale = await tx
      .selectDistinct({ id: tradeItems.tradeId })
      .from(tradeItems)
      .innerJoin(trades, eq(trades.id, tradeItems.tradeId))
      .where(and(eq(trades.status, 'proposed'), inArray(tradeItems.playerId, items.map((i) => i.playerId))));
    if (stale.length) {
      await tx.update(trades).set({ status: 'canceled', note: 'A player in it was traded elsewhere.', respondedAt: now }).where(inArray(trades.id, stale.map((s) => s.id)));
    }
    return { moved: items.length, canceled: null };
  });
}

/** The receiver declines, or the proposer withdraws. */
export async function rejectTrade(db: Db, user: SessionUser, tradeId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const trade = await loadOpenTrade(tx, tradeId);
    const team = await teamOf(tx, user, trade.leagueId);
    if (team.id === trade.receiverTeamId) {
      await tx.update(trades).set({ status: 'declined', respondedAt: now }).where(eq(trades.id, tradeId));
      return 'declined' as const;
    }
    assert(team.id === trade.proposerTeamId, 'That trade isn’t yours.');
    await tx.update(trades).set({ status: 'canceled', note: 'Withdrawn.', respondedAt: now }).where(eq(trades.id, tradeId));
    return 'canceled' as const;
  });
}

/** Trades the user's team is part of, newest first, with players and sports. */
export async function tradesFor(db: Db, user: SessionUser, leagueId: string) {
  const mine = await teamOf(db, user, leagueId);
  const list = await db
    .select()
    .from(trades)
    .where(and(eq(trades.leagueId, leagueId), or(eq(trades.proposerTeamId, mine.id), eq(trades.receiverTeamId, mine.id))))
    .orderBy(desc(trades.createdAt))
    .limit(50);
  if (list.length === 0) return [];
  const items = await db
    .select({ tradeId: tradeItems.tradeId, fromTeamId: tradeItems.fromTeamId, playerId: players.id, fullName: players.fullName, sport: players.sport, proTeam: players.proTeam, positions: players.positions })
    .from(tradeItems)
    .innerJoin(players, eq(players.id, tradeItems.playerId))
    .where(inArray(tradeItems.tradeId, list.map((t) => t.id)));
  return list.map((t) => ({
    ...t,
    incoming: t.receiverTeamId === mine.id,
    proposerGives: items.filter((i) => i.tradeId === t.id && i.fromTeamId === t.proposerTeamId),
    receiverGives: items.filter((i) => i.tradeId === t.id && i.fromTeamId === t.receiverTeamId),
  }));
}

/** Number of offers waiting on the user's answer, for the tab badge. */
export async function pendingTradeCount(db: Db, teamId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(trades)
    .where(and(eq(trades.receiverTeamId, teamId), eq(trades.status, 'proposed'))) as [{ n: number }];
  return n;
}
