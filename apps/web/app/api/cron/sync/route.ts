import { NextResponse } from 'next/server';
import { runSync } from '@uf/server';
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
  const result = await runSync(await getDb(), getProvider(), { sport: 'NBA', budgetMs: 50_000 });
  return NextResponse.json(result);
}
