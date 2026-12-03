import { currentRoster, rankingSince, rankPlayers } from '@uf/server';
import { slotList } from '@uf/core';
import { PlayerTable } from '@/components/PlayerTable';
import { pickSport, POSITION_FILTERS, SportSwitch } from '@/components/SportSwitch';
import { getDb } from '@/lib/db';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function PlayersPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ sport?: string }>;
}) {
  const { id } = await params;
  const { sport: asked } = await searchParams;
  const { league, teams, myTeam, sports, draftFor } = await memberLeague(id, `/leagues/${id}/players`);
  const sport = pickSport(sports, asked);
  const db = await getDb();
  const s = league.settings;
  const [ranked, roster] = await Promise.all([
    rankPlayers(db, { sport, rules: s.sports[sport].scoring, since: rankingSince(sport), leagueId: id }),
    currentRoster(db, myTeam.id, sport),
  ]);
  const cfg = s.sports[sport].roster;
  return (
    <>
      <SportSwitch sports={sports} current={sport} href={(x) => `/leagues/${id}/players?sport=${x}`} />
      <PlayerTable
        key={sport}
        leagueId={id}
        myTeamId={myTeam.id}
        canAdd={draftFor(sport)?.status === 'complete'}
        rosterFull={roster.length >= slotList(cfg.starters).length + cfg.bench}
        myRoster={roster.map((p) => ({ id: p.playerId, fullName: p.fullName }))}
        teamNames={Object.fromEntries(teams.map((t) => [t.id, t.name]))}
        positions={POSITION_FILTERS[sport]}
        players={ranked.map((p) => ({
          id: p.id, fullName: p.fullName, proTeam: p.proTeam, positions: p.positions, injuryStatus: p.injuryStatus,
          avgPoints: p.avgPoints, gamesPlayed: p.gamesPlayed, teamId: p.teamId,
        }))}
      />
    </>
  );
}
