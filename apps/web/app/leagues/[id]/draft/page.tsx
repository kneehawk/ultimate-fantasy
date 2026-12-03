import Link from 'next/link';
import { draftState, rankingSince, rankPlayers } from '@uf/server';
import { DraftRoom } from '@/components/DraftRoom';
import { getDb } from '@/lib/db';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { league, teams, myTeam, draft, isCommissioner, sport } = await memberLeague(id, `/leagues/${id}/draft`);
  if (!draft) {
    return (
      <div className="card">
        <p style={{ marginTop: 0 }}>The draft hasn’t started yet.</p>
        <p className="muted">
          {isCommissioner ? 'Start it from the League tab once everyone has joined.' : 'The commissioner starts it from the League tab.'}
          {' '}Meanwhile, check the <Link href={`/leagues/${id}/players`}>player rankings</Link>.
        </p>
      </div>
    );
  }
  const db = await getDb();
  const [state, ranked] = await Promise.all([
    draftState(db, draft.id),
    rankPlayers(db, { sport, rules: league.settings.sports[sport].scoring, since: rankingSince(sport), leagueId: id }),
  ]);
  return (
    <DraftRoom
      initial={state}
      players={ranked.map((p) => ({ id: p.id, fullName: p.fullName, proTeam: p.proTeam, positions: p.positions, avgPoints: p.avgPoints, gamesPlayed: p.gamesPlayed, injuryStatus: p.injuryStatus }))}
      teams={teams.map((t) => ({ id: t.id, name: t.name }))}
      myTeamId={myTeam.id}
      isCommissioner={isCommissioner}
    />
  );
}
