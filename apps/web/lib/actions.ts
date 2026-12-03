'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  addDropPlayer, createLeague, dropPlayer, joinLeague, loadLeague, makePick, runSync, setLineup, signIn, signUp,
  startDraft, UserError,
} from '@uf/server';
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

export async function startDraftAction(_: FormState, f: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = str(f, 'leagueId');
  const res = await attempt(async () => {
    await startDraft(await getDb(), user, leagueId, { secondsPerPick: Number(str(f, 'secondsPerPick')) });
  });
  if (res?.error) return res;
  redirect(`/leagues/${leagueId}/draft`);
}

export async function pickAction(draftId: string, playerId: string): Promise<FormState> {
  const user = await requireUser();
  return attempt(async () => {
    const r = await makePick(await getDb(), user, draftId, playerId);
    return { ok: `Drafted ${r.player}.` };
  });
}

export async function setLineupAction(teamId: string, leagueId: string, slots: Record<string, string>): Promise<FormState> {
  const user = await requireUser();
  const res = await attempt(async () => {
    const { effectiveDate } = await setLineup(await getDb(), user, teamId, slots);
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
    const r = await runSync(db, getProvider(), { sport: view.sport, budgetMs: 40_000 });
    const lines = r.dates.reduce((n, d) => n + d.statRows, 0);
    return { ok: `Updated ${r.dates.length} day(s), ${lines} stat lines${r.remaining ? `. ${r.remaining} older days still to load; press again.` : '.'}` };
  });
  revalidatePath(`/leagues/${leagueId}`, 'layout');
  return res;
}
