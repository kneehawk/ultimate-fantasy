import { notFound } from 'next/navigation';
import { currentRoster, lineupLock, rankingSince, rankPlayers, weekFor, weekScores } from '@uf/server';
import { easternDate, slotList, SPORT_NAMES } from '@uf/core';
import { upcomingSeason } from '@uf/stats';
import { LineupEditor } from '@/components/LineupEditor';
import { getDb } from '@/lib/db';
import { range, shortDate } from '@/lib/format';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function TeamPage({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  const { id, teamId } = await params;
  const { league, teams, myTeam, sports, draftFor } = await memberLeague(id, `/leagues/${id}/team/${teamId}`);
  const team = teams.find((t) => t.id === teamId);
  if (!team) notFound();
  const db = await getDb();
  const s = league.settings;
  const today = easternDate();
  const week = weekFor(s, today);
  const scores = week ? await weekScores(db, id, s, teams.map((t) => t.id), week) : null;
  const mine = teamId === myTeam.id;
  const drafted = sports.filter((sp) => draftFor(sp)?.status === 'complete');

  const sections = await Promise.all(drafted.map(async (sport) => {
    const [roster, lock, ranked] = await Promise.all([
      currentRoster(db, teamId, sport),
      lineupLock(db, sport),
      rankPlayers(db, { sport, rules: s.sports[sport].scoring, since: rankingSince(sport), leagueId: id }),
    ]);
    return { sport, roster, lock, avg: new Map(ranked.map((p) => [p.id, p])) };
  }));

  return (
    <>
      <h2>{team.name} <span className="muted small">{team.ownerName}</span></h2>
      {week && <p className="muted small">Week {week.number}: {range(week.start, week.end)}. FP/G is fantasy points per game this season (last season for a sport in its off-season).</p>}
      {sections.length === 0 && <p className="muted">No sport has drafted yet.</p>}
      {sections.map(({ sport, roster, lock, avg }) => {
        const firstTip = lock.firstStart?.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
        // Off-season if the sport's next season hasn't started by the end of this week.
        const offSeason = week && upcomingSeason(sport, week.start)[0] > week.end;
        return (
          <section key={sport}>
            <h2>{SPORT_NAMES[sport]} {offSeason && <span className="chip">off-season: scores from {shortDate(upcomingSeason(sport, week!.start)[0])}</span>}</h2>
            {mine && (
              <p className="muted small">
                {lock.locked
                  ? 'Today’s games have started, so lineup changes count from tomorrow.'
                  : firstTip
                    ? `Changes count for today until the first game at ${firstTip} ET.`
                    : 'Changes count from today.'}
                {' '}Starters score; bench players don’t.
                {s.seasonStart > lock.today && ` Scoring starts ${shortDate(s.seasonStart)}.`}
              </p>
            )}
            <LineupEditor
              leagueId={id}
              teamId={teamId}
              editable={mine}
              sport={sport}
              starters={slotList(s.sports[sport].roster.starters)}
              weekLabel={week ? `Wk ${week.number}` : 'Week'}
              players={roster.map((p) => ({
                id: p.playerId,
                fullName: p.fullName,
                proTeam: p.proTeam,
                positions: p.positions,
                injuryStatus: p.injuryStatus,
                slot: p.slot,
                avgPoints: avg.get(p.playerId)?.avgPoints ?? 0,
                weekPoints: scores?.byPlayer[teamId]?.[p.playerId] ?? 0,
              }))}
            />
          </section>
        );
      })}
    </>
  );
}
