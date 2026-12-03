'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { addDropAction, type FormState } from '@/lib/actions';

interface P {
  id: string; fullName: string; proTeam: string | null; positions: string[]; injuryStatus: string | null;
  avgPoints: number; gamesPlayed: number; teamId: string | null;
}

export function PlayerTable({ leagueId, myTeamId, canAdd, rosterFull, myRoster, teamNames, players, positions }: {
  leagueId: string; myTeamId: string; canAdd: boolean; rosterFull: boolean; positions: string[];
  myRoster: { id: string; fullName: string }[]; teamNames: Record<string, string>; players: P[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('All');
  const [show, setShow] = useState<'free' | 'all'>(canAdd ? 'free' : 'all');
  const [dropId, setDropId] = useState('');
  const [msg, setMsg] = useState<FormState>();
  const [busy, start] = useTransition();
  const q = query.trim().toLowerCase();
  const list = players.filter((p) =>
    (show === 'all' || !p.teamId) &&
    (position === 'All' || p.positions.includes(position)) &&
    (!q || p.fullName.toLowerCase().includes(q) || (p.proTeam ?? '').toLowerCase() === q),
  );

  const add = (p: P) => start(async () => {
    const f = new FormData();
    f.set('leagueId', leagueId); f.set('teamId', myTeamId); f.set('addPlayerId', p.id); f.set('dropPlayerId', dropId);
    const r = await addDropAction(undefined, f);
    setMsg(r);
    if (!r?.error) { setDropId(''); router.refresh(); }
  });

  return (
    <>
      <div className="card">
        <div className="row">
          <input placeholder="Search players or team (e.g. BOS)" value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 1 }} aria-label="Search players" />
          <select value={position} onChange={(e) => setPosition(e.target.value)} aria-label="Position">
            {positions.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select value={show} onChange={(e) => setShow(e.target.value as 'free' | 'all')} aria-label="Show">
            <option value="free">Free agents</option>
            <option value="all">All players</option>
          </select>
        </div>
        {canAdd && (
          <div className="row" style={{ marginTop: 10 }}>
            <label style={{ flex: 1 }}>
              {rosterFull ? 'Your roster is full. Choose who to drop when adding:' : 'Drop someone when adding (optional):'}
              <select value={dropId} onChange={(e) => setDropId(e.target.value)}>
                <option value="">{rosterFull ? 'Choose a player to drop' : 'Nobody'}</option>
                {myRoster.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
              </select>
            </label>
          </div>
        )}
        {msg?.error && <p className="error" role="alert">{msg.error}</p>}
        {msg?.ok && <p className="ok">{msg.ok}</p>}
      </div>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>#</th><th>Player</th><th>Pos</th><th className="num">GP</th><th className="num">FP/G</th><th>Status</th></tr></thead>
          <tbody>
            {list.slice(0, 250).map((p) => (
              <tr key={p.id} className={p.teamId === myTeamId ? 'mine' : undefined}>
                <td className="muted small">{players.indexOf(p) + 1}</td>
                <td>
                  {p.fullName} <span className="muted small">{p.proTeam}</span>
                  {p.injuryStatus && <span className="chip" style={{ marginLeft: 6 }}>{p.injuryStatus}</span>}
                </td>
                <td>{p.positions.join('/')}</td>
                <td className="num">{p.gamesPlayed}</td>
                <td className="num">{p.gamesPlayed ? p.avgPoints.toFixed(1) : '—'}</td>
                <td>
                  {p.teamId ? <span className="muted small">{teamNames[p.teamId]}</span>
                    : canAdd ? <button className="small" disabled={busy || (rosterFull && !dropId)} onClick={() => add(p)}>Add</button>
                    : <span className="muted small">Available</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="muted">No players match. If the list is empty, press Load stats on the League tab.</p>}
      </div>
    </>
  );
}
