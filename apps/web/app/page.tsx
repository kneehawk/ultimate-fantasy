import Link from 'next/link';
import { myLeagues } from '@uf/server';
import { ActionForm } from '@/components/ActionForm';
import { SportPicker } from '@/components/SportPicker';
import { enabledSports } from '@uf/core';
import { createLeagueAction, joinLeagueAction } from '@/lib/actions';
import { getDb } from '@/lib/db';
import { currentUser } from '@/lib/session';

export default async function Home() {
  const user = await currentUser();
  if (!user) {
    return (
      <main style={{ maxWidth: 560 }}>
        <h1>One fantasy league. Every season.</h1>
        <p className="sub">
          Draft, set lineups and play head-to-head with friends across sports. NBA, NHL and WNBA are live now in the
          same league, with football and baseball coming next.
        </p>
        <div className="row" style={{ marginTop: 20 }}>
          <Link className="button" href="/signup">Create an account</Link>
          <Link className="button secondary" href="/login">Sign in</Link>
        </div>
      </main>
    );
  }
  const leagues = await myLeagues(await getDb(), user.id);
  return (
    <main>
      <h1>Your leagues</h1>
      {leagues.length === 0 ? (
        <p className="sub">You’re not in a league yet. Create one and invite friends, or join with a code.</p>
      ) : (
        <div className="card">
          <table>
            <tbody>
              {leagues.map((l) => (
                <tr key={l.id}>
                  <td><Link href={`/leagues/${l.id}`}><strong>{l.name}</strong></Link></td>
                  <td className="muted">{l.teamName}</td>
                  <td className="num">{enabledSports(l.settings).map((s) => <span key={s} className="chip" style={{ marginLeft: 4 }}>{s}</span>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="grid2">
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Create a league</h2>
          <ActionForm action={createLeagueAction} submit="Create league" pending="Creating…">
            <label>League name<input name="name" required minLength={2} maxLength={40} /></label>
            <label>Your team name<input name="teamName" required minLength={2} maxLength={40} /></label>
            <label>
              Teams
              <select name="teamCount" defaultValue="8">
                {Array.from({ length: 15 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <SportPicker />
            <p className="muted small" style={{ margin: 0 }}>Head-to-head by week. Each sport has its own draft. You can change sports until the first draft starts.</p>
          </ActionForm>
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Join a league</h2>
          <ActionForm action={joinLeagueAction} submit="Join league" pending="Joining…">
            <label>Invite code<input name="code" required maxLength={6} style={{ textTransform: 'uppercase' }} /></label>
            <label>Your team name<input name="teamName" required minLength={2} maxLength={40} /></label>
          </ActionForm>
        </div>
      </div>
    </main>
  );
}
