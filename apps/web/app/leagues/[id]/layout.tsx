import type { ReactNode } from 'react';
import { Tabs } from '@/components/Tabs';
import { memberLeague } from '@/lib/league';

export default async function LeagueLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { league, myTeam, draft } = await memberLeague(id, `/leagues/${id}`);
  const base = `/leagues/${id}`;
  const items = [
    { href: base, label: 'League' },
    { href: `${base}/draft`, label: draft?.status === 'complete' ? 'Draft results' : 'Draft' },
    ...(draft?.status === 'complete'
      ? [
          { href: `${base}/matchup`, label: 'Matchup' },
          { href: `${base}/team/${myTeam.id}`, label: 'My team' },
          { href: `${base}/players`, label: 'Players' },
        ]
      : [{ href: `${base}/players`, label: 'Player rankings' }]),
  ];
  return (
    <main>
      <h1>{league.name}</h1>
      <p className="sub" style={{ margin: 0 }}>{myTeam.name} · <span className="chip">NBA</span></p>
      <Tabs items={items} />
      {children}
    </main>
  );
}
