import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, easternDate } from '@uf/core';
import { openDb, matchups, type Db } from '@uf/db';
import { FixtureProvider } from '@uf/stats';
import {
  addDropPlayer, createLeague, createSession, currentRoster, draftState, joinLeague, leagueTable, lineupLock, loadLeague,
  makePick, rankPlayers, rankingSince, runSync, setLineup, signIn, signUp, startDraft, userForSession, weekFor, weekScores,
  type SessionUser,
} from '../src/index';

// Mid-season, 3pm Eastern: before that day's fixture games (6:30pm ET).
const NOW = new Date('2026-12-03T20:00:00Z');
const at = (mins: number) => new Date(NOW.getTime() + mins * 60_000);

let db: Db;
let alice: SessionUser;
let bob: SessionUser;
let leagueId: string;

beforeAll(async () => {
  db = await openDb({ dataDir: 'memory' });
}, 60_000);

describe('accounts', () => {
  it('signs up, signs in and resolves sessions', async () => {
    alice = await signUp(db, { email: 'Alice@Example.com', password: 'correct horse', displayName: 'Alice' });
    bob = await signUp(db, { email: 'bob@example.com', password: 'battery staple', displayName: 'Bob' });
    await expect(signUp(db, { email: 'alice@example.com', password: 'whatever1', displayName: 'A' })).rejects.toThrow(/already exists/);
    await expect(signIn(db, { email: 'alice@example.com', password: 'wrong pass' })).rejects.toThrow(/don’t match/);
    const me = await signIn(db, { email: 'ALICE@example.com', password: 'correct horse' });
    const { token } = await createSession(db, me.id, NOW);
    expect((await userForSession(db, token, NOW))?.email).toBe('alice@example.com');
    expect(await userForSession(db, token, new Date(NOW.getTime() + 61 * 86_400_000))).toBeNull();
    expect(await userForSession(db, 'nope', NOW)).toBeNull();
  });
});

describe('stats sync (fixture feed)', () => {
  it('backfills the season to date and marks finished days complete', async () => {
    const provider = new FixtureProvider(() => NOW);
    let r = await runSync(db, provider, { sport: 'NBA', now: NOW, budgetMs: 60_000 });
    expect(r.players).toBe(128);
    expect(r.remaining).toBe(0);
    expect(r.dates.find((d) => d.date === '2026-12-02')?.complete).toBe(true);
    expect(r.dates.find((d) => d.date === '2026-12-03')?.complete).toBe(false);
    r = await runSync(db, provider, { sport: 'NBA', now: NOW });
    expect(r.dates.map((d) => d.date)).toEqual(['2026-12-03']); // only today is left to refresh
    expect(r.players).toBeNull();
  }, 60_000);
});

describe('lineup lock', () => {
  it('locks lineups once the first game of the day starts', async () => {
    const before = await lineupLock(db, 'NBA', new Date('2026-12-03T20:00:00Z'));
    expect(before.locked).toBe(false);
    expect(before.effectiveDate).toBe('2026-12-03');
    const after = await lineupLock(db, 'NBA', new Date('2026-12-03T23:45:00Z'));
    expect(after.locked).toBe(true);
    expect(after.effectiveDate).toBe('2026-12-04');
  });
});

describe('league, draft, rosters and scoring', () => {
  it('creates and joins a league', async () => {
    const league = await createLeague(db, alice, { name: 'Hoops Friends', teamCount: 4, teamName: 'Alice Allstars' }, NOW);
    leagueId = league.id;
    expect(league.settings.sports.NBA.enabled).toBe(true);
    expect(league.settings.sports.NFL.enabled).toBe(false);
    await expect(joinLeague(db, bob, { inviteCode: 'ZZZZZZ', teamName: 'Bob Ballers' })).rejects.toThrow(/invite code/);
    await joinLeague(db, bob, { inviteCode: league.inviteCode.toLowerCase(), teamName: 'Bob Ballers' });
    const view = await loadLeague(db, leagueId, bob.id);
    expect(view.teams.map((t) => t.name)).toEqual(['Alice Allstars', 'Bob Ballers']);
    expect(view.isCommissioner).toBe(false);
  });

  it('ranks players by fantasy points per game', async () => {
    const view = await loadLeague(db, leagueId, alice.id);
    const ranked = await rankPlayers(db, { sport: 'NBA', rules: view.league.settings.sports.NBA.scoring, since: rankingSince('NBA', NOW), leagueId });
    expect(ranked).toHaveLength(128);
    expect(ranked[0]!.gamesPlayed).toBeGreaterThan(20);
    expect(ranked[0]!.avgPoints).toBeGreaterThanOrEqual(ranked[50]!.avgPoints);
  });

  it('runs a live snake draft with manual and auto picks', async () => {
    await expect(startDraft(db, bob, leagueId, { secondsPerPick: 60 }, NOW)).rejects.toThrow(/commissioner/);
    const draft = await startDraft(db, alice, leagueId, { secondsPerPick: 60 }, NOW);
    expect(draft.rounds).toBe(13);
    await expect(joinLeague(db, await signUp(db, { email: 'c@x.io', password: '12345678', displayName: 'C' }), { inviteCode: (await loadLeague(db, leagueId, alice.id)).league.inviteCode, teamName: 'Late' })).rejects.toThrow(/already drafted/);

    let state = await draftState(db, draft.id, NOW);
    const first = state.onClock!.teamId;
    const firstOwner = first === (await loadLeague(db, leagueId, alice.id)).myTeam.id ? alice : bob;
    const other = firstOwner === alice ? bob : alice;
    const ranked = await rankPlayers(db, { sport: 'NBA', rules: (await loadLeague(db, leagueId, alice.id)).league.settings.sports.NBA.scoring, since: rankingSince('NBA', NOW), leagueId });
    // Only the team on the clock picks, except the commissioner (Alice) can pick for anyone.
    if (firstOwner === alice) await expect(makePick(db, bob, draft.id, ranked[0]!.id, NOW)).rejects.toThrow(/not your pick/);
    await makePick(db, firstOwner, draft.id, ranked[0]!.id, at(0.5));
    await expect(makePick(db, other, draft.id, ranked[0]!.id, at(0.6))).rejects.toThrow(/already been drafted/);

    // Nobody picks for a long time: every remaining pick is made automatically.
    state = await draftState(db, draft.id, at(60 * 24));
    expect(state.status).toBe('complete');
    expect(state.picks).toHaveLength(26);
    expect(state.picks[1]!.teamId).not.toBe(first); // snake: the other team picks 2nd and 3rd
    expect(state.picks[2]!.teamId).not.toBe(first);
    expect(state.picks.slice(1).every((p) => p.autoPicked)).toBe(true);
    expect(new Set(state.picks.map((p) => p.playerId)).size).toBe(26);
  });

  it('sets lineups, schedules the season and scores it', async () => {
    const draftDone = at(60 * 24);
    const view = await loadLeague(db, leagueId, alice.id);
    const s = view.league.settings;
    // The last auto-pick lands about 26 minutes in, so scoring starts the next day.
    expect(s.seasonStart).toBe(addDays(easternDate(NOW), 1));
    const roster = await currentRoster(db, view.myTeam.id);
    expect(roster).toHaveLength(13);
    expect(roster.filter((p) => p.slot !== 'BN')).toHaveLength(8);
    const sched = await db.select().from(matchups);
    expect(sched.length).toBeGreaterThan(10);

    // Bench a starter, start a bench player who fits UTIL.
    const starter = roster.find((p) => p.slot === 'UTIL')!;
    const bench = roster.find((p) => p.slot === 'BN')!;
    await setLineup(db, alice, view.myTeam.id, { [starter.playerId]: 'BN', [bench.playerId]: 'UTIL' }, draftDone);
    await expect(setLineup(db, bob, view.myTeam.id, {}, draftDone)).rejects.toThrow(/your own team/);
    const centerless = roster.find((p) => !p.positions.includes('C'))!;
    await expect(setLineup(db, alice, view.myTeam.id, { [centerless.playerId]: 'C' }, draftDone)).rejects.toThrow(/can’t play C/);

    // Free agents: full roster needs a drop.
    const ranked = await rankPlayers(db, { sport: 'NBA', rules: s.sports.NBA.scoring, since: rankingSince('NBA', NOW), leagueId });
    const fa = ranked.find((p) => !p.teamId)!;
    await expect(addDropPlayer(db, alice, view.myTeam.id, { addPlayerId: fa.id }, draftDone)).rejects.toThrow(/roster is full/);
    await addDropPlayer(db, alice, view.myTeam.id, { addPlayerId: fa.id, dropPlayerId: starter.playerId }, draftDone);
    const owned = ranked.find((p) => p.teamId && p.teamId !== view.myTeam.id)!;
    await expect(addDropPlayer(db, alice, view.myTeam.id, { addPlayerId: owned.id, dropPlayerId: bench.playerId }, draftDone)).rejects.toThrow(/already on a team/);

    // Two weeks later, with stats synced, both teams have points and standings exist.
    const later = new Date(draftDone.getTime() + 16 * 86_400_000);
    await runSync(db, new FixtureProvider(() => later), { sport: 'NBA', now: later, budgetMs: 60_000 });
    const week = weekFor(s, s.seasonStart)!;
    const scores = await weekScores(db, leagueId, s, 'NBA', week);
    for (const t of view.teams) expect(scores.byTeam[t.id]).toBeGreaterThan(0);
    // Only starters count: 8 starters, never the bench player we swapped out.
    expect(Object.keys(scores.byPlayer[view.myTeam.id]!)).toHaveLength(8);
    expect(scores.byPlayer[view.myTeam.id]![starter.playerId]).toBeUndefined();
    const table = await leagueTable(db, leagueId, s, 'NBA', view.teams.map((t) => t.id), later);
    const games = table.standings.reduce((n, r) => n + r.wins + r.losses + r.ties, 0);
    expect(games).toBeGreaterThanOrEqual(4);
  }, 60_000);

});
