/**
 * Full stats sync from the command line, with no time limit. Useful for the
 * first backfill of a season: `pnpm --filter @uf/server sync`.
 */
import { openDb } from '@uf/db';
import { providerFromEnv } from '@uf/stats';
import { runSync } from './sync';

const db = await openDb();
const provider = providerFromEnv();
for (;;) {
  const r = await runSync(db, provider, { sport: 'NBA', budgetMs: 60_000 });
  for (const d of r.dates) console.log(`${d.date}: ${d.games} games, ${d.statRows} stat lines${d.complete ? '' : ' (not final yet)'}`);
  if (r.players !== null) console.log(`players: ${r.players}`);
  if (r.remaining === 0) break;
}
console.log(`Done (${provider.name}).`);
process.exit(0);
