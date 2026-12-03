import { eq, inArray, notInArray, and, sql } from 'drizzle-orm';
import { addDays, dateRange, easternDate, type Sport } from '@uf/core';
import { games, playerGameStats, players, syncState, type Db } from '@uf/db';
import { latestSeason, type ProviderPlayer, type StatsProvider } from '@uf/stats';

async function getState<T>(db: Db, key: string): Promise<T | undefined> {
  const row = await db.query.syncState.findFirst({ where: eq(syncState.key, key) });
  return row?.value as T | undefined;
}
async function setState(db: Db, key: string, value: unknown) {
  await db
    .insert(syncState)
    .values({ key, value })
    .onConflictDoUpdate({ target: syncState.key, set: { value, updatedAt: new Date() } });
}

async function upsertPlayers(db: Db, list: ProviderPlayer[]) {
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    await db
      .insert(players)
      .values(chunk.map((p) => ({ ...p, active: true })))
      .onConflictDoUpdate({
        target: players.providerId,
        set: {
          fullName: sql`excluded.full_name`,
          proTeam: sql`excluded.pro_team`,
          positions: sql`excluded.positions`,
          active: true,
        },
      });
  }
}

/** Pulls the active player list and marks everyone else inactive. */
export async function syncPlayers(db: Db, provider: StatsProvider, sport: Sport) {
  const list = await provider.players(sport);
  if (list.length === 0) return 0;
  // Dedupe: feeds occasionally repeat a player across pages.
  const unique = [...new Map(list.map((p) => [p.providerId, p])).values()];
  await upsertPlayers(db, unique);
  await db
    .update(players)
    .set({ active: false })
    .where(and(eq(players.sport, sport), notInArray(players.providerId, unique.map((p) => p.providerId))));
  return unique.length;
}

/** Ingests games and box scores for one date. Returns whether the date is complete. */
export async function syncDate(db: Db, provider: StatsProvider, sport: Sport, date: string, now = new Date()) {
  const dayGames = await provider.games(sport, date);
  for (const g of dayGames) {
    await db
      .insert(games)
      .values({ ...g, startsAt: g.startsAt ? new Date(g.startsAt) : null })
      .onConflictDoUpdate({ target: games.providerId, set: { status: g.status, startsAt: g.startsAt ? new Date(g.startsAt) : null, label: g.label, gameDate: g.gameDate } });
  }
  const anyStarted = dayGames.some((g) => g.status !== 'scheduled');
  let statRows = 0;
  if (anyStarted || dayGames.length === 0) {
    const lines = await provider.gameStats(sport, date);
    const missing = lines.map((l) => l.player).filter((p): p is ProviderPlayer => !!p);
    if (missing.length) {
      const known = await db.select({ providerId: players.providerId }).from(players).where(inArray(players.providerId, [...new Set(missing.map((p) => p.providerId))]));
      const have = new Set(known.map((k) => k.providerId));
      const add = [...new Map(missing.filter((p) => !have.has(p.providerId)).map((p) => [p.providerId, p])).values()];
      if (add.length) await db.insert(players).values(add.map((p) => ({ ...p, active: true }))).onConflictDoNothing();
    }
    const ids = await db.select({ id: players.id, providerId: players.providerId }).from(players).where(eq(players.sport, sport));
    const idOf = new Map(ids.map((r) => [r.providerId, r.id]));
    const values = lines
      .filter((l) => idOf.has(l.providerPlayerId))
      .map((l) => ({ playerId: idOf.get(l.providerPlayerId)!, gameId: l.gameId, gameDate: l.gameDate, stats: l.stats }));
    for (let i = 0; i < values.length; i += 500) {
      await db
        .insert(playerGameStats)
        .values(values.slice(i, i + 500))
        .onConflictDoUpdate({ target: [playerGameStats.playerId, playerGameStats.gameId], set: { stats: sql`excluded.stats`, gameDate: sql`excluded.game_date` } });
    }
    statRows = values.length;
  }
  const today = easternDate(now);
  const complete = date < today && dayGames.every((g) => g.status === 'final' || g.status === 'postponed');
  return { date, games: dayGames.length, statRows, complete };
}

export interface SyncResult {
  provider: string;
  players: number | null;
  dates: { date: string; games: number; statRows: number; complete: boolean }[];
  remaining: number;
}

/**
 * Brings stats up to date: refreshes players once a day, then ingests today,
 * yesterday, and any earlier day of the season not yet complete (oldest
 * first), stopping when the time budget runs out. Safe to call repeatedly;
 * a later call picks up where this one stopped.
 */
export async function runSync(
  db: Db,
  provider: StatsProvider,
  opts: { sport: Sport; now?: Date; budgetMs?: number; forcePlayers?: boolean },
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const started = Date.now();
  const budget = opts.budgetMs ?? 45_000;
  const sport = opts.sport;
  const today = easternDate(now);

  let playerCount: number | null = null;
  const playersKey = `${provider.name}:${sport}:playersSyncedAt`;
  const lastPlayers = await getState<string>(db, playersKey);
  if (opts.forcePlayers || !lastPlayers || Date.parse(lastPlayers) < now.getTime() - 20 * 3_600_000) {
    playerCount = await syncPlayers(db, provider, sport);
    await setState(db, playersKey, now.toISOString());
  }

  const finalKey = `${provider.name}:${sport}:completeDates`;
  const complete = new Set(await getState<string[]>(db, finalKey) ?? []);
  // The current season, or the last one in the off-season (for rankings).
  const [seasonStart, seasonEnd] = latestSeason(sport, today);
  const last = today < seasonEnd ? today : seasonEnd;
  const all = seasonStart <= last ? dateRange(seasonStart, last) : [];
  const pending = all.filter((d) => !complete.has(d));
  const recent = [today, addDays(today, -1)].filter((d) => pending.includes(d));
  const queue = [...recent, ...pending.filter((d) => !recent.includes(d))];

  const done: SyncResult['dates'] = [];
  for (const date of queue) {
    if (Date.now() - started > budget) break;
    const r = await syncDate(db, provider, sport, date, now);
    done.push(r);
    if (r.complete) {
      complete.add(date);
      await setState(db, finalKey, [...complete].sort());
    }
  }
  return { provider: provider.name, players: playerCount, dates: done, remaining: queue.length - done.length };
}

/** Syncs several sports one after another, sharing one time budget. */
export async function runSyncAll(db: Db, provider: StatsProvider, opts: { sports: Sport[]; now?: Date; budgetMs?: number }) {
  const started = Date.now();
  const budget = opts.budgetMs ?? 45_000;
  const results: (SyncResult & { sport: Sport })[] = [];
  for (const sport of opts.sports) {
    const left = budget - (Date.now() - started);
    if (left <= 2_000) break;
    results.push({ sport, ...(await runSync(db, provider, { sport, now: opts.now, budgetMs: left })) });
  }
  const skipped = opts.sports.length - results.length;
  return { results, remaining: results.reduce((n, r) => n + r.remaining, 0) + skipped };
}
