import { desc } from 'drizzle-orm';
import { syncState } from '@uf/db';
import { ActionForm } from '@/components/ActionForm';
import { syncNowAction } from '@/lib/actions';
import { getDb, getProvider } from '@/lib/db';

export async function SyncCard({ leagueId }: { leagueId: string }) {
  const db = await getDb();
  const [last] = await db.select({ at: syncState.updatedAt }).from(syncState).orderBy(desc(syncState.updatedAt)).limit(1);
  const source = getProvider().name === 'espn' ? 'ESPN' : getProvider().name;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <strong>Stats</strong>
          <div className="muted small">
            {last ? `Last updated ${last.at.toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' })} ET` : 'Not loaded yet'}
            {' '}· from {source}. Updates automatically each morning.
          </div>
        </div>
        <ActionForm action={syncNowAction} submit={last ? 'Refresh stats' : 'Load stats'} pending="Loading stats…" className="row" secondary={!!last}>
          <input type="hidden" name="leagueId" value={leagueId} />
        </ActionForm>
      </div>
    </div>
  );
}
