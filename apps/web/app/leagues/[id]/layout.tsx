import type { ReactNode } from 'react';
import { Tabs } from '@/components/Tabs';
import { memberLeague } from '@/lib/league';
import { pendingTradeCount } from '@uf/server';
import { getDb } from '@/lib/db';

export default async function LeagueLayout({ children, params }: { children: ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { league, myTeam, sports, seasonStarted } = await memberLeague(id, `/leagues/${id}`);
  const base = `/leagues/${id}`;
  const pending = seasonStarted ? await pendingTradeCount(await getDb(), myTeam.id) : 0;
  const items = [
    { href: base, label: 'League' },
    { href: `${base}/draft`, label: 'Drafts' },
    ...(seasonStarted
      ? [
          { href: `${base}/matchup`, label: 'Matchup' },
          { href: `${base}/team/${myTeam.id}`, label: 'My team' },
          { href: `${base}/trades`, label: pending ? `Trades (${pending})` : 'Trades' },
        ]
      : []),
    { href: `${base}/players`, label: 'Players' },
  ];
  return (
    <main>
      <h1>{league.name}</h1>
      <p className="sub" style={{ margin: 0 }}>
        {myTeam.name} · {sports.map((s) => <span key={s} className="chip" style={{ marginRight: 4 }}>{s}</span>)}
      </p>
      <Tabs items={items} />
      {children}
    </main>
  );
}
