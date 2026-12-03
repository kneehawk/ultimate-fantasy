import Link from 'next/link';
import { inArray } from 'drizzle-orm';
import { players } from '@uf/db';
import { SPORT_NAMES, type Sport } from '@uf/core';
import { currentRoster, leagueTable, weekScores } from '@uf/server';
import { getDb } from '@/lib/db';
import { pts, range } from '@/lib/format';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function MatchupPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ week?: string; team?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { league, teams, myTeam } = await memberLeague(id, `/leagues/${id}/matchup`);
  const db = await getDb();
  const s = league.settings;
  const teamIds = teams.map((t) => t.id);
  const table = await leagueTable(db, id, s, teamIds);
  const weekNo = Number(sp.week) || table.currentWeek?.number || 1;
  const week = table.weeks.find((w) => w.number === weekNo);
  const focus = sp.team ?? myTeam.id;
  const m = table.schedule.find((x) => x.week === weekNo && (x.home === focus || x.away === focus));
  const name = new Map(teams.map((t) => [t.id, t.name]));
  const nav = (n: number) => `/leagues/${id}/matchup?week=${n}&team=${focus}`;

  if (!week) return <p className="muted">No such week.</p>;
  const header = (
    <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
      {weekNo > 1 ? <Link href={nav(weekNo - 1)}>← Week {weekNo - 1}</Link> : <span />}
      <strong>Week {weekNo} <span className="muted small">{range(week.start, week.end)}</span></strong>
      {weekNo < table.weeks.length ? <Link href={nav(weekNo + 1)}>Week {weekNo + 1} →</Link> : <span />}
    </div>
  );
  if (!m) return <>{header}<p className="muted">{name.get(focus)} has a bye this week.</p></>;

  const scores = await weekScores(db, id, s, teamIds, week);
  const multi = s.normalization === 'zscore';
  const sides = await Promise.all([m.away, m.home].map(async (teamId) => {
    const scored = scores.byPlayer[teamId] ?? {};
    const roster = await currentRoster(db, teamId);
    const ids = [...new Set([...Object.keys(scored), ...roster.filter((p) => p.slot !== 'BN').map((p) => p.playerId)])];
    const info = ids.length
      ? await db.select({ id: players.id, fullName: players.fullName, proTeam: players.proTeam, sport: players.sport }).from(players).where(inArray(players.id, ids))
      : [];
    const rows = info.map((p) => ({ ...p, points: scored[p.id] ?? 0 }));
    const bySport = scores.activeSports.map((sport: Sport) => ({
      sport,
      total: scores.sportTotals[teamId]?.[sport] ?? 0,
      rows: rows.filter((r) => r.sport === sport).sort((a, b) => b.points - a.points),
    }));
    return { teamId, bySport, total: scores.score[teamId] ?? 0 };
  }));

  return (
    <>
      {header}
      <div className="card score">
        <div><div>{name.get(m.away)}</div><div className="pts">{pts(sides[0]!.total)}</div></div>
        <div className="muted">at</div>
        <div className="right"><div>{name.get(m.home)}</div><div className="pts">{pts(sides[1]!.total)}</div></div>
      </div>
      {scores.activeSports.length === 0 && <p className="muted">No drafted sport has games this week.</p>}
      <div className="grid2">
        {sides.map((side) => (
          <div key={side.teamId} className="card">
            <strong><Link href={`/leagues/${id}/team/${side.teamId}`}>{name.get(side.teamId)}</Link></strong>
            {side.bySport.map((g) => (
              <div key={g.sport}>
                <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
                  <span className="muted small">{SPORT_NAMES[g.sport]}</span>
                  <span className="muted small">{pts(g.total)} fantasy pts</span>
                </div>
                <table><tbody>
                  {g.rows.map((r) => (
                    <tr key={r.id}><td>{r.fullName} <span className="muted small">{r.proTeam}</span></td><td className="num">{pts(r.points)}</td></tr>
                  ))}
                </tbody></table>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="muted small">
        Points count only while a player is in a starting slot.
        {multi && ' The big numbers are weekly scores: each sport’s fantasy points compared across the whole league, so every sport counts equally (100 is average).'}
        {' '}Press Refresh stats on the League tab for the latest box scores.
      </p>
    </>
  );
}
