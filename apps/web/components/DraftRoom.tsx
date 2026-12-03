'use client';
import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { DraftState } from '@uf/server';
import { pickAction } from '@/lib/actions';

interface Player {
  id: string; fullName: string; proTeam: string | null; positions: string[];
  avgPoints: number; gamesPlayed: number; injuryStatus: string | null;
}

const POSITIONS = ['All', 'G', 'F', 'C'];

export function DraftRoom({ initial, players, teams, myTeamId, isCommissioner }: {
  initial: DraftState; players: Player[]; teams: { id: string; name: string }[]; myTeamId: string; isCommissioner: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [offset, setOffset] = useState(() => Date.parse(initial.serverTime) - Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState('All');
  const [message, setMessage] = useState<{ error?: string; ok?: string }>();
  const [busy, startTransition] = useTransition();
  const name = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/drafts/${state.id}`, { cache: 'no-store' });
    if (!res.ok) return;
    const next = (await res.json()) as DraftState;
    setOffset(Date.parse(next.serverTime) - Date.now());
    setState(next);
  }, [state.id]);

  // Poll every 2 seconds while the draft is live; the server makes overdue auto-picks on each poll.
  useEffect(() => {
    if (state.status !== 'live') return;
    const poll = setInterval(refresh, 2000);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [state.status, refresh]);

  useEffect(() => {
    if (state.status === 'complete') router.refresh();
  }, [state.status, router]);

  const drafted = new Set(state.picks.map((p) => p.playerId));
  const q = query.trim().toLowerCase();
  const available = players.filter((p) =>
    !drafted.has(p.id) &&
    (position === 'All' || p.positions.includes(position)) &&
    (!q || p.fullName.toLowerCase().includes(q) || (p.proTeam ?? '').toLowerCase() === q),
  );

  const onClock = state.onClock;
  const myTurn = onClock?.teamId === myTeamId;
  const canPick = !!onClock && (myTurn || isCommissioner);
  const secondsLeft = onClock ? Math.max(0, Math.ceil((Date.parse(onClock.deadline) - (now + offset)) / 1000)) : 0;
  const picksUntilMine = (() => {
    if (!onClock) return null;
    const n = state.order.length;
    for (let k = state.picks.length; k < n * state.rounds; k++) {
      const round = Math.floor(k / n);
      const i = k % n;
      const team = round % 2 === 0 ? state.order[i] : state.order[n - 1 - i];
      if (team === myTeamId) return k - state.picks.length;
    }
    return null;
  })();

  const pick = (p: Player) => {
    setMessage(undefined);
    startTransition(async () => {
      const r = await pickAction(state.id, p.id);
      setMessage(r);
      await refresh();
    });
  };

  const myPicks = state.picks.filter((p) => p.teamId === myTeamId);
  const recent = [...state.picks].reverse().slice(0, 12);

  return (
    <>
      {onClock ? (
        <div className={`card clock${myTurn ? ' you' : ''}`}>
          <div>
            <div className="muted small">Round {Math.floor(state.picks.length / state.order.length) + 1} · Pick {state.picks.length + 1} of {state.order.length * state.rounds}</div>
            <div><strong>{myTurn ? 'You’re on the clock!' : `${name.get(onClock.teamId)} is picking`}</strong></div>
          </div>
          <div className="time" aria-live="polite">{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</div>
          {!myTurn && picksUntilMine !== null && <div className="muted">Your pick in {picksUntilMine} {picksUntilMine === 1 ? 'pick' : 'picks'}</div>}
          {!myTurn && isCommissioner && <div className="muted small">As commissioner you can pick for them.</div>}
        </div>
      ) : (
        <div className="card"><strong>The draft is complete.</strong> <span className="muted">Lineups are set automatically; adjust them under My team.</span></div>
      )}
      {message?.error && <p className="error" role="alert">{message.error}</p>}

      <div className="draft-layout">
        {state.status === 'live' && (
          <div className="card">
            <div className="row" style={{ marginBottom: 8 }}>
              <input placeholder="Search players or team (e.g. BOS)" value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: 1 }} aria-label="Search players" />
              <select value={position} onChange={(e) => setPosition(e.target.value)} aria-label="Position">
                {POSITIONS.map((p) => <option key={p}>{p}</option>)}
              </select>
            </div>
            <div className="scroll table-wrap">
              <table>
                <thead><tr><th>Player</th><th>Pos</th><th className="num" title="Fantasy points per game this season">FP/G</th><th /></tr></thead>
                <tbody>
                  {available.slice(0, 200).map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.fullName} <span className="muted small">{p.proTeam}</span>
                        {p.injuryStatus && <span className="chip" style={{ marginLeft: 6 }}>{p.injuryStatus}</span>}
                      </td>
                      <td>{p.positions.join('/')}</td>
                      <td className="num">{p.gamesPlayed ? p.avgPoints.toFixed(1) : '—'}</td>
                      <td className="num"><button className="small" disabled={!canPick || busy} onClick={() => pick(p)}>Draft</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {available.length === 0 && <p className="muted">No players match.</p>}
            </div>
          </div>
        )}
        <div>
          <div className="card">
            <strong>Your team ({myPicks.length}/{state.rounds})</strong>
            <ol style={{ paddingLeft: 20, marginBottom: 0 }}>
              {myPicks.map((p) => <li key={p.overall}>{p.player.fullName} <span className="muted small">{p.player.positions.join('/')} · {p.player.proTeam}</span></li>)}
            </ol>
          </div>
          <div className="card">
            <strong>Recent picks</strong>
            <table><tbody>
              {recent.map((p) => (
                <tr key={p.overall} className={p.teamId === myTeamId ? 'mine' : undefined}>
                  <td className="muted small">{p.overall}</td>
                  <td>{p.player.fullName}{p.autoPicked && <span className="chip" style={{ marginLeft: 6 }}>auto</span>}</td>
                  <td className="muted small">{name.get(p.teamId)}</td>
                </tr>
              ))}
            </tbody></table>
            {recent.length === 0 && <p className="muted small">No picks yet.</p>}
          </div>
        </div>
      </div>

      <h2>Board</h2>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Rd</th>{state.order.map((t) => <th key={t}>{name.get(t)}</th>)}</tr></thead>
          <tbody>
            {Array.from({ length: state.rounds }, (_, r) => (
              <tr key={r}>
                <td className="muted">{r + 1}</td>
                {state.order.map((t, i) => {
                  const col = r % 2 === 0 ? i : state.order.length - 1 - i;
                  const overall = r * state.order.length + col + 1;
                  const p = state.picks.find((x) => x.overall === overall);
                  return <td key={t} className="small">{p ? p.player.fullName : overall === state.picks.length + 1 && onClock ? '…' : ''}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
