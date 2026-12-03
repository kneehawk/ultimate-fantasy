import { draftState, rankingSince, rankPlayers } from '@uf/server';
import { SPORT_NAMES } from '@uf/core';
import { DraftRoom } from '@/components/DraftRoom';
import { DraftsCard } from '@/components/DraftsCard';
import { pickSport, POSITION_FILTERS, SportSwitch } from '@/components/SportSwitch';
import { getDb } from '@/lib/db';
import { memberLeague } from '@/lib/league';

export const dynamic = 'force-dynamic';

export default async function DraftPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ sport?: string }>;
}) {
  const { id } = await params;
  const { sport: asked } = await searchParams;
  const { league, teams, myTeam, drafts, draftFor, sports, isCommissioner } = await memberLeague(id, `/leagues/${id}/draft`);
  const sport = pickSport(sports, asked, drafts.find((d) => d.status === 'live')?.sport);
  const draft = draftFor(sport);
  const switcher = <SportSwitch sports={sports} current={sport} href={(s) => `/leagues/${id}/draft?sport=${s}`} />;
  if (!draft) {
    return (
      <>
        {switcher}
        <p className="muted">The {SPORT_NAMES[sport]} draft hasn’t started yet.</p>
        <DraftsCard leagueId={id} sports={sports} drafts={drafts} isCommissioner={isCommissioner} />
      </>
    );
  }
  const db = await getDb();
  const [state, ranked] = await Promise.all([
    draftState(db, draft.id),
    rankPlayers(db, { sport, rules: league.settings.sports[sport].scoring, since: rankingSince(sport), leagueId: id }),
  ]);
  return (
    <>
      {switcher}
      <DraftRoom
        key={draft.id}
        initial={state}
        positions={POSITION_FILTERS[sport]}
        players={ranked.map((p) => ({ id: p.id, fullName: p.fullName, proTeam: p.proTeam, positions: p.positions, avgPoints: p.avgPoints, gamesPlayed: p.gamesPlayed, injuryStatus: p.injuryStatus }))}
        teams={teams.map((t) => ({ id: t.id, name: t.name }))}
        myTeamId={myTeam.id}
        isCommissioner={isCommissioner}
      />
    </>
  );
}
