import 'server-only';
import { notFound } from 'next/navigation';
import { loadLeague, UserError } from '@uf/server';
import { getDb } from './db';
import { requireUser } from './session';

/** The league for the signed-in member, or a 404 for anyone else. */
export async function memberLeague(leagueId: string, path: string) {
  const user = await requireUser(path);
  try {
    return { user, ...(await loadLeague(await getDb(), leagueId, user.id)) };
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
}
