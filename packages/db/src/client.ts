import { fileURLToPath } from 'node:url';
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Opens the database. With a DATABASE_URL it connects to Postgres; without
 * one it uses PGlite (Postgres compiled to WebAssembly) so the app runs
 * locally with nothing to install. `dataDir` 'memory' gives a throwaway db.
 */
export async function openDb(opts: { url?: string; dataDir?: string; migrate?: boolean } = {}): Promise<Db> {
  const url = opts.url ?? process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import('postgres');
    const db = drizzlePostgres(postgres(url, { max: 5, prepare: false }), { schema });
    if (opts.migrate) await migratePostgres(db, { migrationsFolder });
    return db;
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  const dir = opts.dataDir ?? process.env.PGLITE_DIR ?? '.data/pglite';
  const client = dir === 'memory' ? new PGlite() : new PGlite(dir);
  const db = drizzle(client, { schema });
  // Local databases always migrate on open; there's no separate deploy step.
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}
