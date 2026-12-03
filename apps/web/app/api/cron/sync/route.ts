import { NextResponse } from 'next/server';
import { enabledSports, LIVE_SPORTS } from '@uf/core';
import { leagues } from '@uf/db';
import { runSyncAll } from '@uf/server';
import { getDb, getProvider } from '@/lib/db';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

/**
 * Daily stats sync, called by Vercel Cron (see vercel.json). Vercel sends
 * "Authorization: Bearer $CRON_SECRET"; anything else is refused.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const db = await getDb();
  // Only sync sports some league plays, to keep requests to the feed down.
  const used = new Set((await db.select({ settings: leagues.settings }).from(leagues)).flatMap((l) => enabledSports(l.settings)));
  const sports = LIVE_SPORTS.filter((s) => used.has(s));
  const result = await runSyncAll(db, getProvider(), { sports, budgetMs: 50_000 });
  return NextResponse.json(result);
}
