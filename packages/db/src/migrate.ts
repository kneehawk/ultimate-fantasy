/** Applies pending migrations to DATABASE_URL. Run on deploy: `pnpm --filter @uf/db migrate`. */
import { openDb } from './client';

if (!process.env.DATABASE_URL) {
  console.log('DATABASE_URL is not set; skipping migrations (local PGlite migrates itself).');
} else {
  await openDb({ migrate: true });
  console.log('Migrations applied.');
  process.exit(0);
}
