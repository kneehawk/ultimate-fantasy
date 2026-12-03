'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  acceptTrade, proposeTrade, rejectTrade,
  addDropPlayer, createLeague, dropPlayer, joinLeague, loadLeague, makePick, runSyncAll, setLeagueSports, setLineup, signIn,
  signUp, startDraft, UserError,
} from '@uf/server';
import type { Sport } from '@uf/core';
import { syncState } from '@uf/db';
import { eq } from 'drizzle-orm';
import { getDb, getProvider } from './db';
import { requireUser, safeNext, startSession, stopSession } from './session';

export type FormState = { error?: string; ok?: string } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? '');

/** Runs an action, turning UserErrors into a form message. */
async function attempt(fn: () => Promise<FormState | void>): Promise<FormState> {
  try {
    return (await fn()) ?? undefined;
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
}

export async function signUpAction(_: FormState, f: FormData): Promise<FormState> {
  const res = await attempt(async () => {
    const user = await signUp(await getDb(), { email: str(f, 'email'), password: str(f, 'password'), displayName: str(f, 'displayName') });
    await startSession(user.id);
  });
  if (res?.error) return res;
  redirect(safeNext(f.get('next')));
}

export async function signInAction(_: FormState, f: FormData): Promise<FormState> {
  const res = await attempt(async () => {
    const user = await signIn(await getDb(), { email: str(f, 'email'), password: str(f, 'password') });
    await startSession(user.id);
  });
  if (res?.error) return res;
  redirect(safeNext(f.get('next')));
}

export async function signOutAction() {
  await stopSession();
  redirect('/');
}

export async function createLeagueAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  let id = '';
  const res = await attempt(async () => {
    const league = await createLeague(await getDb(), user, {
      name: str(f, 'name'), teamName: str(f, 'teamName'), teamCount: Number(str(f, 'teamCount')),
      sports: f.getAll('sports').map(String),
    });
    id = league.id;
  });
  if (res?.error) return res;
  redirect(`/leagues/${id}`);
}

export async function joinLeagueAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  let id = '';
  const res = await attempt(async () => {
    const league = await joinLeague(await getDb(), user, { inviteCode: str(f, 'code'), teamName: str(f, 'teamName') });
    id = league.id;
  });
  if (res?.error) return res;
  redirect(`/leagues/${id}`);
}

export async function setSportsAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const res = await attempt(async () => {
    await setLeagueSports(await getDb(), user, leagueId, f.getAll('sports').map(String));
    return { ok: 'Sports saved.' };
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  return res;
}

export async function startDraftAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const sport = str(f, 'sport') as Sport;
  const res = await attempt(async () => {
    await startDraft(await getDb(), user, leagueId, { sport, secondsPerPick: Number(str(f, 'secondsPerPick')) });
  });
  if (res?.error) return res;
  redirect(`/leagues/${leagueId}/draft?sport=${sport}`);
}

export async function pickAction(draftId: string, playerId: string): Promise<FormState> {
  const user = await requireUser();
  return attempt(async () => {
    const r = await makePick(await getDb(), user, draftId, playerId);
    return { ok: `Drafted ${r.player}.` };
  });
}

export async function setLineupAction(teamId: string, leagueId: string, sport: Sport, slots: Record<string, string>): Promise<FormState> {
  const user = await requireUser();
  const res = await attempt(async () => {
    const { effectiveDate } = await setLineup(await getDb(), user, teamId, sport, slots);
    return { ok: `Lineup saved. It counts from ${effectiveDate}.` };
  });
  revalidatePath(`/leagues/${leagueId}/team/${teamId}`);
  return res;
}

export async function addDropAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const teamId = str(f, 'teamId');
  const res = await attempt(async () => {
    const { effectiveDate } = await addDropPlayer(await getDb(), user, teamId, {
      addPlayerId: str(f, 'addPlayerId'), dropPlayerId: str(f, 'dropPlayerId') || null,
    });
    return { ok: `Added. They count from ${effectiveDate}.` };
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  return res;
}

export async function dropAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const teamId = str(f, 'teamId');
  const res = await attempt(async () => {
    await dropPlayer(await getDb(), user, teamId, str(f, 'playerId'));
    return { ok: 'Dropped.' };
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  return res;
}

const MANUAL_SYNC_GAP_MS = 2 * 60_000;

/** "Refresh stats" button: any member can pull the latest box scores, at most every 2 minutes. */
export async function syncNowAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const db = await getDb();
  const res = await attempt(async () => {
    const view = await loadLeague(db, leagueId, user.id);
    const key = 'manualSyncAt';
    const last = await db.query.syncState.findFirst({ where: eq(syncState.key, key) });
    if (last && Date.now() - Date.parse(String(last.value)) < MANUAL_SYNC_GAP_MS) {
      return { ok: 'Stats were refreshed in the last couple of minutes.' };
    }
    await db.insert(syncState).values({ key, value: new Date().toISOString() })
      .onConflictDoUpdate({ target: syncState.key, set: { value: new Date().toISOString(), updatedAt: new Date() } });
    const r = await runSyncAll(db, getProvider(), { sports: view.sports, budgetMs: 40_000 });
    const days = r.results.reduce((n, x) => n + x.dates.length, 0);
    const lines = r.results.reduce((n, x) => n + x.dates.reduce((m, d) => m + d.statRows, 0), 0);
    return { ok: `Updated ${days} day(s), ${lines} stat lines${r.remaining ? `. ${r.remaining} older days still to load; press again.` : '.'}` };
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  return res;
}

export async function proposeTradeAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const res = await attempt(async () => {
    await proposeTrade(await getDb(), user, {
      leagueId,
      toTeamId: str(f, 'toTeamId'),
      give: f.getAll('give').map(String),
      get: f.getAll('get').map(String),
      message: str(f, 'message'),
    });
    return { ok: 'Offer sent. They’ll see it on their Trades tab.' };
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  return res;
}

export async function respondTradeAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const tradeId = str(f, 'tradeId');
  let done = '';
  const res = await attempt(async () => {
    const db = await getDb();
    if (str(f, 'decision') === 'accept') {
      const r = await acceptTrade(db, user, tradeId);
      if (r.canceled) return { error: r.canceled };
      done = 'accepted';
      return;
    }
    done = await rejectTrade(db, user, tradeId);
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  if (res?.error) return res;
  // The offer's card disappears, so confirm on the page instead of in the form.
  redirect(`/leagues/${leagueId}/trades?done=${done}`);
}
