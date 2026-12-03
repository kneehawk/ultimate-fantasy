import { currentRoster, rankingSince, rankPlayers } from '@uf/server';
import { slotList } from '@uf/core';
import { PlayerTable } from '@/components/PlayerTable';
import { getDb } from '@/lib/db';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function PlayersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { league, teams, myTeam, draft, sport } = await memberLeague(id, `/leagues/${id}/players`);
  const db = await getDb();
  const s = league.settings;
  const [ranked, roster] = await Promise.all([
    rankPlayers(db, { sport, rules: s.sports[sport].scoring, since: rankingSince(sport), leagueId: id }),
    currentRoster(db, myTeam.id),
  ]);
  const cfg = s.sports[sport].roster;
  return (
    <PlayerTable
      leagueId={id}
      myTeamId={myTeam.id}
      canAdd={draft?.status === 'complete'}
      rosterFull={roster.length >= slotList(cfg.starters).length + cfg.bench}
      myRoster={roster.map((p) => ({ id: p.playerId, fullName: p.fullName }))}
      teamNames={Object.fromEntries(teams.map((t) => [t.id, t.name]))}
      players={ranked.map((p) => ({
        id: p.id, fullName: p.fullName, proTeam: p.proTeam, positions: p.positions, injuryStatus: p.injuryStatus,
        avgPoints: p.avgPoints, gamesPlayed: p.gamesPlayed, teamId: p.teamId,
      }))}
    />
  );
}
