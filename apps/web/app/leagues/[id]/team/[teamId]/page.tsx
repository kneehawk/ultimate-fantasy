import { notFound } from 'next/navigation';
import { currentRoster, lineupLock, rankingSince, rankPlayers, weekFor, weekScores } from '@uf/server';
import { easternDate, slotList } from '@uf/core';
import { LineupEditor } from '@/components/LineupEditor';
import { getDb } from '@/lib/db';
import { range, shortDate } from '@/lib/format';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function TeamPage({ params }: { params: Promise<{ id: string; teamId: string }> }) {
  const { id, teamId } = await params;
  const { league, teams, myTeam, sport } = await memberLeague(id, `/leagues/${id}/team/${teamId}`);
  const team = teams.find((t) => t.id === teamId);
  if (!team) notFound();
  const db = await getDb();
  const s = league.settings;
  const [roster, lock, ranked] = await Promise.all([
    currentRoster(db, teamId),
    lineupLock(db, sport),
    rankPlayers(db, { sport, rules: s.sports[sport].scoring, since: rankingSince(sport), leagueId: id }),
  ]);
  const week = weekFor(s, easternDate());
  const scores = week ? await weekScores(db, id, s, sport, week) : null;
  const avg = new Map(ranked.map((p) => [p.id, p]));
  const firstTip = lock.firstStart?.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
  const mine = teamId === myTeam.id;

  return (
    <>
      <h2>{team.name} <span className="muted small">{team.ownerName}</span></h2>
      {mine && (
        <p className="muted small">
          {lock.locked
            ? 'Today’s games have started, so lineup changes count from tomorrow.'
            : firstTip
              ? `Lineup changes count for today until the first tip-off at ${firstTip} ET.`
              : 'Lineup changes count from today.'}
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
      {week && <p className="muted small">Week {week.number}: {range(week.start, week.end)}. FP/G is fantasy points per game this season.</p>}
    </>
  );
}
