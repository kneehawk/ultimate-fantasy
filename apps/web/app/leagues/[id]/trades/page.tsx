import Link from 'next/link';
import { currentRoster, tradesFor } from '@uf/server';
import { SPORT_NAMES, type Sport } from '@uf/core';
import { ActionForm } from '@/components/ActionForm';
import { proposeTradeAction, respondTradeAction } from '@/lib/actions';
import { getDb } from '@/lib/db';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

type P = { playerId: string; fullName: string; sport: Sport; proTeam: string | null; positions: string[] };

function PlayerList({ players }: { players: P[] }) {
  return (
    <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
      {players.map((p) => (
        <li key={p.playerId}>{p.fullName} <span className="muted small">{p.sport} · {p.positions.join('/')} · {p.proTeam}</span></li>
      ))}
    </ul>
  );
}

function Picker({ name, players, sports }: { name: 'give' | 'get'; players: P[]; sports: Sport[] }) {
  return (
    <>
      {sports.map((s) => {
        const list = players.filter((p) => p.sport === s);
        if (list.length === 0) return null;
        return (
          <div key={s}>
            <div className="muted small" style={{ marginTop: 8 }}>{SPORT_NAMES[s]}</div>
            {list.map((p) => (
              <label key={p.playerId} style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--fg)', fontSize: 14, padding: '3px 0' }}>
                <input type="checkbox" name={name} value={p.playerId} />
                {p.fullName} <span className="muted small">{p.positions.join('/')} · {p.proTeam}</span>
              </label>
            ))}
          </div>
        );
      })}
    </>
  );
}

export default async function TradesPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ with?: string; done?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { user, teams, myTeam, sports } = await memberLeague(id, `/leagues/${id}/trades`);
  const db = await getDb();
  const others = teams.filter((t) => t.id !== myTeam.id);
  const partner = others.find((t) => t.id === sp.with) ?? others[0];
  const name = new Map(teams.map((t) => [t.id, t.name]));
  const [list, mine, theirs] = await Promise.all([
    tradesFor(db, user, id),
    currentRoster(db, myTeam.id),
    partner ? currentRoster(db, partner.id) : Promise.resolve([]),
  ]);
  const open = list.filter((t) => t.status === 'proposed');
  const past = list.filter((t) => t.status !== 'proposed').slice(0, 10);

  const doneText: Record<string, string> = {
    accepted: 'Trade done. New players are on your bench; set your lineup under My team.',
    declined: 'Offer declined.',
    canceled: 'Offer withdrawn.',
  };
  return (
    <>
      {sp.done && doneText[sp.done] && <p className="ok" style={{ marginTop: 12 }}>{doneText[sp.done]}</p>}
      {open.length > 0 && <h2>Open offers</h2>}
      {open.map((t) => (
        <div key={t.id} className={`card${t.incoming ? ' clock you' : ''}`} style={{ display: 'block' }}>
          <strong>{t.incoming ? `${name.get(t.proposerTeamId)} offers you a trade` : `Your offer to ${name.get(t.receiverTeamId)}`}</strong>
          {t.message && <p style={{ margin: '6px 0' }}>“{t.message}”</p>}
          <div className="grid2">
            <div><span className="muted small">{t.incoming ? 'You get' : 'You give'}</span><PlayerList players={t.proposerGives} /></div>
            <div><span className="muted small">{t.incoming ? 'You give' : 'You get'}</span><PlayerList players={t.receiverGives} /></div>
          </div>
          <div className="row">
            {t.incoming && (
              <ActionForm action={respondTradeAction} submit="Accept trade" pending="Trading…" className="row">
                <input type="hidden" name="leagueId" value={id} />
                <input type="hidden" name="tradeId" value={t.id} />
                <input type="hidden" name="decision" value="accept" />
              </ActionForm>
            )}
            <ActionForm action={respondTradeAction} submit={t.incoming ? 'Decline' : 'Withdraw offer'} pending="…" className="row" secondary>
              <input type="hidden" name="leagueId" value={id} />
              <input type="hidden" name="tradeId" value={t.id} />
              <input type="hidden" name="decision" value="reject" />
            </ActionForm>
          </div>
        </div>
      ))}

      <h2>Propose a trade</h2>
      {partner ? (
        <div className="card">
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="muted small">Trade with</span>
            {others.map((t) => (
              <Link key={t.id} href={`/leagues/${id}/trades?with=${t.id}`} className={`button small${t.id === partner.id ? '' : ' secondary'}`}>{t.name}</Link>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 0 }}>
            Mix sports freely, for example an NBA player for NHL players. Players you get go to your bench. Each team has to stay
            within its roster size per sport when the trade goes through, so drop someone first if needed.
          </p>
          <ActionForm action={proposeTradeAction} submit={`Send offer to ${partner.name}`} pending="Sending…">
            <input type="hidden" name="leagueId" value={id} />
            <input type="hidden" name="toTeamId" value={partner.id} />
            <div className="grid2">
              <div><strong>You give</strong><Picker name="give" players={mine} sports={sports} /></div>
              <div><strong>You get from {partner.name}</strong><Picker name="get" players={theirs} sports={sports} /></div>
            </div>
            <label>Note (optional)<input name="message" maxLength={280} placeholder="Say why it’s a good deal" /></label>
          </ActionForm>
        </div>
      ) : <p className="muted">You need another team in the league to trade with.</p>}

      {past.length > 0 && (
        <>
          <h2>Recent trades</h2>
          <div className="card">
            <table><tbody>
              {past.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{name.get(t.proposerTeamId)}</strong> gives {t.proposerGives.map((p) => `${p.fullName} (${p.sport})`).join(', ')}
                    <br /><strong>{name.get(t.receiverTeamId)}</strong> gives {t.receiverGives.map((p) => `${p.fullName} (${p.sport})`).join(', ')}
                  </td>
                  <td><span className="chip">{t.status}</span>{t.note && <div className="muted small">{t.note}</div>}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        </>
      )}
    </>
  );
}
