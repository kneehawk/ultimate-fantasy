'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { canFillSlot, type Sport } from '@uf/core';
import { dropAction, setLineupAction, type FormState } from '@/lib/actions';

interface Row {
  id: string; fullName: string; proTeam: string | null; positions: string[]; injuryStatus: string | null;
  slot: string; avgPoints: number; weekPoints: number;
}

export function LineupEditor({ leagueId, teamId, editable, sport, starters, players, weekLabel }: {
  leagueId: string; teamId: string; editable: boolean; sport: Sport; starters: string[]; players: Row[]; weekLabel: string;
}) {
  const router = useRouter();
  const [slots, setSlots] = useState(() => Object.fromEntries(players.map((p) => [p.id, p.slot])));
  const [msg, setMsg] = useState<FormState>();
  const [busy, start] = useTransition();
  const slotTypes = [...new Set(starters)];
  const order = (slot: string) => (slot === 'BN' ? 99 : slotTypes.indexOf(slot));
  const sorted = [...players].sort((a, b) => order(a.slot) - order(b.slot) || b.avgPoints - a.avgPoints);
  const dirty = players.some((p) => slots[p.id] !== p.slot);

  // Count how full each slot type is in the edited lineup.
  const used = new Map<string, number>();
  for (const s of Object.values(slots)) used.set(s, (used.get(s) ?? 0) + 1);
  const cap = (slot: string) => starters.filter((s) => s === slot).length;

  const open: string[] = [];
  for (const slot of slotTypes) for (let i = used.get(slot) ?? 0; i < cap(slot); i++) open.push(slot);

  const save = () => start(async () => {
    const changed = Object.fromEntries(players.filter((p) => slots[p.id] !== p.slot).map((p) => [p.id, slots[p.id]!]));
    const r = await setLineupAction(teamId, leagueId, sport, changed);
    setMsg(r);
    if (!r?.error) router.refresh();
  });

  const drop = (p: Row) => {
    if (!window.confirm(`Drop ${p.fullName}? Another team can pick them up.`)) return;
    start(async () => {
      const f = new FormData();
      f.set('leagueId', leagueId); f.set('teamId', teamId); f.set('playerId', p.id);
      const r = await dropAction(undefined, f);
      setMsg(r);
      router.refresh();
    });
  };

  return (
    <div className="card table-wrap">
      <table>
        <thead>
          <tr><th>Slot</th><th>Player</th><th className="num">FP/G</th><th className="num">{weekLabel}</th>{editable && <th />}</tr>
        </thead>
        <tbody>
          {sorted.map((p) => {
            const slot = slots[p.id]!;
            const over = slot !== 'BN' && (used.get(slot) ?? 0) > cap(slot);
            return (
              <tr key={p.id}>
                <td className="slot">
                  {editable ? (
                    <select value={slot} onChange={(e) => setSlots({ ...slots, [p.id]: e.target.value })} aria-label={`Slot for ${p.fullName}`} style={over ? { borderColor: 'var(--bad)' } : undefined}>
                      {slotTypes.filter((s) => canFillSlot(sport, s, p.positions)).map((s) => <option key={s}>{s}</option>)}
                      <option value="BN">BN</option>
                    </select>
                  ) : slot}
                </td>
                <td>
                  {p.fullName} <span className="muted small">{p.positions.join('/')} · {p.proTeam}</span>
                  {p.injuryStatus && <span className="chip" style={{ marginLeft: 6 }}>{p.injuryStatus}</span>}
                </td>
                <td className="num">{p.avgPoints.toFixed(1)}</td>
                <td className="num">{p.weekPoints.toFixed(1)}</td>
                {editable && <td className="num"><button className="secondary small" disabled={busy} onClick={() => drop(p)}>Drop</button></td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      {players.length === 0 && <p className="muted">No players yet.</p>}
      {editable && open.length > 0 && players.length > 0 && (
        <p className="error">Empty starting {open.length === 1 ? 'slot' : 'slots'}: {open.join(', ')}. Move a bench player in, or add a free agent.</p>
      )}
      {editable && (
        <div className="row" style={{ marginTop: 12 }}>
          <button disabled={!dirty || busy} onClick={save}>{busy ? 'Saving…' : 'Save lineup'}</button>
          {dirty && <button className="secondary" disabled={busy} onClick={() => setSlots(Object.fromEntries(players.map((p) => [p.id, p.slot])))}>Undo changes</button>}
          {msg?.error && <p className="error" role="alert">{msg.error}</p>}
          {msg?.ok && <p className="ok">{msg.ok}</p>}
        </div>
      )}
    </div>
  );
}
