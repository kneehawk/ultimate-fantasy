import { randomInt } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import {
  addDays, autoLineup, canFillSlot, draftRounds, easternDate, roundRobinSchedule, seasonWeeks, slotList, snakeOrder,
  type LeagueSettings, type Sport,
} from '@uf/core';
import { draftPicks, drafts, leagues, matchups, players, rosterSpots, teams, type Db } from '@uf/db';
import { SEASON_WINDOWS, seasonYearFor } from '@uf/stats';
import { UserError, assert } from './errors';
import type { SessionUser } from './auth';
import { LIVE_SPORT } from './leagues';
import { rankPlayers, type RankedPlayer } from './players';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Season-to-date window used for rankings, e.g. 2026-10-20 for the 2026-27 NBA season. */
export function rankingSince(sport: Sport, now = new Date()) {
  return SEASON_WINDOWS[sport](seasonYearFor(sport, easternDate(now)))[0];
}

/** Commissioner starts the draft now with whoever has joined, in a random order. */
export async function startDraft(db: Db, user: SessionUser, leagueId: string, opts: { secondsPerPick: number }, now = new Date()) {
  const league = await db.query.leagues.findFirst({ where: eq(leagues.id, leagueId) });
  assert(league, 'League not found.');
  assert(league.commissionerId === user.id, 'Only the commissioner can start the draft.');
  const leagueTeams = await db.select().from(teams).where(eq(teams.leagueId, leagueId));
  assert(leagueTeams.length >= 2, 'You need at least 2 teams to draft. Share the invite link first.');
  const seconds = Math.trunc(opts.secondsPerPick);
  assert(seconds >= 10 && seconds <= 3600, 'Pick time must be between 10 seconds and an hour.');
  const sport = LIVE_SPORT;
  const settings: LeagueSettings = { ...league.settings, teamCount: leagueTeams.length };

  return db.transaction(async (tx) => {
    const existing = await tx.query.drafts.findFirst({ where: eq(drafts.leagueId, leagueId) });
    assert(!existing, 'The draft has already started.');
    await tx.update(leagues).set({ settings }).where(eq(leagues.id, leagueId));
    const [draft] = await tx
      .insert(drafts)
      .values({
        leagueId,
        sport,
        status: 'live',
        startsAt: now,
        order: shuffle(leagueTeams.map((t) => t.id)),
        rounds: draftRounds(settings.sports[sport].roster),
        secondsPerPick: seconds,
        pickDeadline: new Date(now.getTime() + seconds * 1000),
      })
      .returning();
    return draft!;
  });
}

async function lockDraft(tx: Tx, draftId: string) {
  const [draft] = await tx.select().from(drafts).where(eq(drafts.id, draftId)).for('update');
  if (!draft) throw new UserError('Draft not found.');
  const league = (await tx.query.leagues.findFirst({ where: eq(leagues.id, draft.leagueId) }))!;
  const picks = await tx.select().from(draftPicks).where(eq(draftPicks.draftId, draftId)).orderBy(asc(draftPicks.overall));
  return { draft, league, picks };
}

/** Best available player for a team: the top-ranked one who fills an open starting slot, else the top-ranked one. */
function choosePlayer(
  ranked: RankedPlayer[],
  taken: Set<string>,
  teamPlayers: { id: string; positions: string[] }[],
  settings: LeagueSettings,
  sport: Sport,
) {
  const available = ranked.filter((p) => !taken.has(p.id));
  assert(available.length > 0, 'No players left to draft.');
  const starters = settings.sports[sport].roster.starters;
  const lineup = autoLineup(sport, starters, teamPlayers);
  const open = slotList(starters);
  for (const slot of lineup.values()) {
    const i = open.indexOf(slot);
    if (i >= 0) open.splice(i, 1);
  }
  return available.find((p) => open.some((s) => canFillSlot(sport, s, p.positions))) ?? available[0]!;
}

/**
 * Makes any picks whose clock ran out and finishes the draft after the last
 * pick. Runs inside every draft read and write, so no background job is needed.
 */
async function advance(tx: Tx, state: Awaited<ReturnType<typeof lockDraft>>, now: Date) {
  const { draft, league } = state;
  const order = snakeOrder(draft.order, draft.rounds);
  let ranked: RankedPlayer[] | null = null;
  while (draft.status === 'live' && draft.pickDeadline && draft.pickDeadline <= now) {
    const slot = order[state.picks.length]!;
    ranked ??= await rankPlayers(tx as unknown as Db, {
      sport: draft.sport, rules: league.settings.sports[draft.sport].scoring, since: rankingSince(draft.sport, now), leagueId: league.id,
    });
    const taken = new Set(state.picks.map((p) => p.playerId));
    const byId = new Map(ranked.map((p) => [p.id, p]));
    const teamPlayers = state.picks.filter((p) => p.teamId === slot.teamId).map((p) => ({ id: p.playerId, positions: byId.get(p.playerId)?.positions ?? [] }));
    const player = choosePlayer(ranked, taken, teamPlayers, league.settings, draft.sport);
    const pickedAt = draft.pickDeadline;
    await recordPick(tx, state, slot.teamId, player.id, true, pickedAt);
  }
}

async function recordPick(tx: Tx, state: Awaited<ReturnType<typeof lockDraft>>, teamId: string, playerId: string, auto: boolean, at: Date) {
  const { draft } = state;
  const overall = state.picks.length + 1;
  const [pick] = await tx.insert(draftPicks).values({ draftId: draft.id, overall, teamId, playerId, autoPicked: auto, pickedAt: at }).returning();
  state.picks.push(pick!);
  if (overall >= draft.order.length * draft.rounds) {
    draft.status = 'complete';
    draft.pickDeadline = null;
    await completeDraft(tx, state, at);
  } else {
    draft.pickDeadline = new Date(at.getTime() + draft.secondsPerPick * 1000);
  }
  await tx.update(drafts).set({ status: draft.status, pickDeadline: draft.pickDeadline }).where(eq(drafts.id, draft.id));
}

/** Sets starting lineups, moves the season start to tomorrow, and builds the schedule. */
async function completeDraft(tx: Tx, state: Awaited<ReturnType<typeof lockDraft>>, at: Date) {
  const { draft, league, picks } = state;
  const sport = draft.sport;
  const seasonStart = addDays(easternDate(at), 1);
  const settings: LeagueSettings = { ...league.settings, seasonStart };
  if (settings.seasonEnd < seasonStart) settings.seasonEnd = seasonStart;
  await tx.update(leagues).set({ settings }).where(eq(leagues.id, league.id));
  league.settings = settings;

  const ps = await tx.select({ id: players.id, positions: players.positions }).from(players);
  const pos = new Map(ps.map((p) => [p.id, p.positions]));
  for (const teamId of draft.order) {
    const mine = picks.filter((p) => p.teamId === teamId).map((p) => ({ id: p.playerId, positions: pos.get(p.playerId) ?? [] }));
    const lineup = autoLineup(sport, settings.sports[sport].roster.starters, mine);
    if (mine.length) {
      await tx.insert(rosterSpots).values(
        mine.map((p) => ({ leagueId: league.id, teamId, playerId: p.id, sport, slot: lineup.get(p.id) ?? 'BN', fromDate: seasonStart })),
      );
    }
  }

  const weeks = seasonWeeks(settings);
  const schedule = roundRobinSchedule(draft.order, weeks.length);
  if (schedule.length) {
    await tx.insert(matchups).values(
      schedule.map((m) => ({ leagueId: league.id, week: m.week, half: weeks[m.week - 1]!.half, homeTeamId: m.home, awayTeamId: m.away })),
    );
  }
}

export async function makePick(db: Db, user: SessionUser, draftId: string, playerId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const state = await lockDraft(tx, draftId);
    await advance(tx, state, now);
    const { draft, league } = state;
    assert(draft.status === 'live', 'The draft is over.');
    const slot = snakeOrder(draft.order, draft.rounds)[state.picks.length]!;
    const team = await tx.query.teams.findFirst({ where: eq(teams.id, slot.teamId) });
    const isCommish = league.commissionerId === user.id;
    assert(team && (team.ownerId === user.id || isCommish), 'It’s not your pick.');
    const player = await tx.query.players.findFirst({ where: eq(players.id, playerId) });
    assert(player && player.sport === draft.sport, 'Player not found.');
    assert(!state.picks.some((p) => p.playerId === playerId), `${player.fullName} has already been drafted.`);
    await recordPick(tx, state, slot.teamId, playerId, false, now);
    return { overall: state.picks.length, player: player.fullName };
  });
}

/** Everything the draft room shows. Also makes any overdue auto-picks. */
export async function draftState(db: Db, draftId: string, now = new Date()) {
  const state = await db.transaction(async (tx) => {
    const s = await lockDraft(tx, draftId);
    await advance(tx, s, now);
    return s;
  });
  const { draft, picks } = state;
  const order = snakeOrder(draft.order, draft.rounds);
  const names = await db
    .select({ id: players.id, fullName: players.fullName, positions: players.positions, proTeam: players.proTeam })
    .from(draftPicks)
    .innerJoin(players, eq(players.id, draftPicks.playerId))
    .where(eq(draftPicks.draftId, draftId));
  const byId = new Map(names.map((n) => [n.id, n]));
  return {
    id: draft.id,
    leagueId: draft.leagueId,
    status: draft.status,
    rounds: draft.rounds,
    secondsPerPick: draft.secondsPerPick,
    order: draft.order,
    onClock: draft.status === 'live' ? { ...order[picks.length]!, deadline: draft.pickDeadline!.toISOString() } : null,
    picks: picks.map((p) => ({ ...p, pickedAt: p.pickedAt.toISOString(), player: byId.get(p.playerId)! })),
    serverTime: now.toISOString(),
  };
}
export type DraftState = Awaited<ReturnType<typeof draftState>>;
