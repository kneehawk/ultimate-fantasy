import { NextResponse } from 'next/server';
import { draftState, loadLeague, UserError } from '@uf/server';
import { getDb } from '@/lib/db';
import { currentUser } from '@/lib/session';

/** Draft room polling endpoint. Also triggers overdue auto-picks. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  const { id } = await params;
  const db = await getDb();
  try {
    const state = await draftState(db, id);
    await loadLeague(db, state.leagueId, user.id); // members only
    return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 404 });
    throw e;
  }
}
