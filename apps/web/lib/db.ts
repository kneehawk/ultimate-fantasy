import 'server-only';
import { openDb, type Db } from '@uf/db';
import { providerFromEnv, type StatsProvider } from '@uf/stats';

const g = globalThis as unknown as { ufDb?: Promise<Db>; ufProvider?: StatsProvider };

/** One database handle per server process (survives dev hot reloads). */
export function getDb(): Promise<Db> {
  g.ufDb ??= openDb();
  return g.ufDb;
}

export function getProvider(): StatsProvider {
  g.ufProvider ??= providerFromEnv();
  return g.ufProvider;
}
