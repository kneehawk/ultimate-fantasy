import Link from 'next/link';
import { headers } from 'next/headers';
import { leagueTable, weekScores } from '@uf/server';
import { ActionForm } from '@/components/ActionForm';
import { DraftsCard } from '@/components/DraftsCard';
import { SportPicker } from '@/components/SportPicker';
import { SyncCard } from '@/components/SyncCard';
import { setSportsAction } from '@/lib/actions';
import { getDb } from '@/lib/db';
import { range, pts } from '@/lib/format';
import { memberLeague } from '@/lib/league';

export default async function LeaguePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { league, teams, myTeam, drafts, sports, locked, seasonStarted, isCommissioner } = await memberLeague(id, `/leagues/${id}`);
  const name = new Map(teams.map((t) => [t.id, t.name]));
  const live = drafts.find((d) => d.status === 'live');

  const draftsCard = <DraftsCard leagueId={id} sports={sports} drafts={drafts} isCommissioner={isCommissioner} />;

  if (!seasonStarted) {
    const h = await headers();
    const origin = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('x-forwarded-host') ?? h.get('host')}`;
    const invite = `${origin}/join/${league.inviteCode}`;
    return (
      <>
        {live && (
          <div className="card clock you">
            <strong>The {live.sport} draft is live.</strong>
            <Link className="button" href={`/leagues/${id}/draft?sport=${live.sport}`}>Go to the draft room</Link>
          </div>
        )}
        {!locked && (
          <div className="card">
            <h2 style={{ marginTop: 0 }}>Invite your league</h2>
            <p className="muted" style={{ marginTop: 0 }}>Send friends this link, or have them enter the code on the home page.</p>
            <div className="row">
              <span className="code">{league.inviteCode}</span>
              <input readOnly value={invite} style={{ flex: 1, minWidth: 220 }} aria-label="Invite link" />
            </div>
          </div>
        )}
        {isCommissioner && !locked && (
          <div className="card">
            <h2 style={{ marginTop: 0 }}>Sports in this league</h2>
            <ActionForm action={setSportsAction} submit="Save sports" pending="Saving…" secondary>
              <input type="hidden" name="leagueId" value={id} />
              <SportPicker selected={sports} />
            </ActionForm>
          </div>
        )}
        <h2>Teams ({teams.length} of {league.settings.teamCount})</h2>
        <div className="card">
          <table><tbody>
            {teams.map((t) => (
              <tr key={t.id} className={t.id === myTeam.id ? 'mine' : undefined}>
                <td><strong>{t.name}</strong></td>
                <td className="muted">{t.ownerName}{t.ownerId === league.commissionerId ? ' · commissioner' : ''}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
        {draftsCard}
        <SyncCard leagueId={id} />
      </>
    );
  }

  const db = await getDb();
  const s = league.settings;
  const teamIds = teams.map((t) => t.id);
  const table = await leagueTable(db, id, s, teamIds);
  const week = table.currentWeek;
  const now = week ? await weekScores(db, id, s, teamIds, week) : null;
  const games = week ? table.schedule.filter((m) => m.week === week.number) : [];
  const played = table.standings.some((r) => r.wins + r.losses + r.ties > 0);
  const multi = s.normalization === 'zscore';

  return (
    <>
      {live && (
        <div className="card clock you">
          <strong>The {live.sport} draft is live.</strong>
          <Link className="button" href={`/leagues/${id}/draft?sport=${live.sport}`}>Go to the draft room</Link>
        </div>
      )}
      {week && (
        <>
          <h2>
            Week {week.number} <span className="muted small">{range(week.start, week.end)}</span>
            {now && now.activeSports.length > 0 && <span className="muted small"> · counting {now.activeSports.join(', ')}</span>}
          </h2>
          <div className="grid2">
            {games.map((m) => (
              <Link key={m.home} href={`/leagues/${id}/matchup?week=${week.number}&team=${m.home}`} className="card score" style={{ textDecoration: 'none', margin: 0 }}>
                <div><div>{name.get(m.away)}</div><div className="pts">{pts(now?.score[m.away])}</div></div>
                <div className="muted">at</div>
                <div className="right"><div>{name.get(m.home)}</div><div className="pts">{pts(now?.score[m.home])}</div></div>
              </Link>
            ))}
          </div>
          {games.length < teams.length / 2 && <p className="muted small">Odd number of teams: one team has a bye this week.</p>}
        </>
      )}
      <h2>Standings</h2>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>#</th><th>Team</th><th className="num">W-L-T</th><th className="num">Points for</th></tr></thead>
          <tbody>
            {table.standings.map((r, i) => (
              <tr key={r.teamId} className={r.teamId === myTeam.id ? 'mine' : undefined}>
                <td>{i + 1}</td>
                <td><Link href={`/leagues/${id}/team/${r.teamId}`}>{name.get(r.teamId)}</Link></td>
                <td className="num">{r.wins}-{r.losses}-{r.ties}</td>
                <td className="num">{pts(r.pointsFor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!played && <p className="muted small">Standings fill in when week 1 ends. Weeks run Monday to Sunday.</p>}
        <p className="muted small">
          {multi
            ? 'Weekly score: each sport’s fantasy points are compared across the league that week, so every sport counts equally. 100 is average; about 115 is a strong week. Sports with no games that week sit out.'
            : 'Weekly score: your starters’ fantasy points.'}
        </p>
      </div>
      {draftsCard}
      <SyncCard leagueId={id} />
    </>
  );
}
