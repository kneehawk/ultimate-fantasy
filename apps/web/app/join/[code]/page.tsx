import Link from 'next/link';
import { leagueByInvite } from '@uf/server';
import { ActionForm } from '@/components/ActionForm';
import { joinLeagueAction } from '@/lib/actions';
import { getDb } from '@/lib/db';
import { currentUser } from '@/lib/session';

export default async function Join({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const league = await leagueByInvite(await getDb(), code);
  const user = await currentUser();
  if (!league) {
    return <main><h1>Invite not found</h1><p className="sub">Check the link with your commissioner.</p></main>;
  }
  const here = `/join/${code}`;
  return (
    <main style={{ maxWidth: 460 }}>
      <p className="muted" style={{ marginBottom: 0 }}>You’re invited to</p>
      <h1>{league.name}</h1>
      {user ? (
        <div className="card">
          <ActionForm action={joinLeagueAction} submit="Join league" pending="Joining…">
            <input type="hidden" name="code" value={league.inviteCode} />
            <label>Your team name<input name="teamName" required minLength={2} maxLength={40} autoFocus /></label>
          </ActionForm>
        </div>
      ) : (
        <div className="row">
          <Link className="button" href={`/signup?next=${encodeURIComponent(here)}`}>Create an account to join</Link>
          <Link className="button secondary" href={`/login?next=${encodeURIComponent(here)}`}>Sign in</Link>
        </div>
      )}
    </main>
  );
}
