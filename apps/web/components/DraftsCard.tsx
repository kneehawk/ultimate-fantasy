import Link from 'next/link';
import { SPORT_NAMES, type Sport } from '@uf/core';
import { ActionForm } from '@/components/ActionForm';
import { startDraftAction } from '@/lib/actions';

type DraftRow = { sport: Sport; status: 'scheduled' | 'live' | 'complete' };

/** One row per sport: start its draft, jump into a live one, or see results. */
export function DraftsCard({ leagueId, sports, drafts, isCommissioner }: {
  leagueId: string; sports: Sport[]; drafts: DraftRow[]; isCommissioner: boolean;
}) {
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Drafts</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Each sport has its own snake draft, usually just before its season. Teams and sports lock when the first one starts.
        Anyone who runs out of time is auto-picked the best available player.
      </p>
      <table><tbody>
        {sports.map((s) => {
          const d = drafts.find((x) => x.sport === s);
          return (
            <tr key={s}>
              <td><strong>{SPORT_NAMES[s]}</strong></td>
              <td>
                {d?.status === 'live' && <Link className="button" href={`/leagues/${leagueId}/draft?sport=${s}`}>Join the live draft</Link>}
                {d?.status === 'complete' && <Link href={`/leagues/${leagueId}/draft?sport=${s}`}>Done · see results</Link>}
                {!d && (isCommissioner ? (
                  <ActionForm action={startDraftAction} submit={`Start ${s} draft`} pending="Starting…" className="row">
                    <input type="hidden" name="leagueId" value={leagueId} />
                    <input type="hidden" name="sport" value={s} />
                    <select name="secondsPerPick" defaultValue="90" aria-label={`Time per pick for ${s}`}>
                      {[30, 60, 90, 120, 180, 300, 600].map((t) => <option key={t} value={t}>{t < 120 ? `${t}s per pick` : `${t / 60} min per pick`}</option>)}
                    </select>
                  </ActionForm>
                ) : <span className="muted">Not started</span>)}
              </td>
            </tr>
          );
        })}
      </tbody></table>
    </div>
  );
}
