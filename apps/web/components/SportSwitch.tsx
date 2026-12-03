import Link from 'next/link';
import type { Sport } from '@uf/core';

/** A row of sport links that keeps the rest of the page's query. */
export function SportSwitch({ sports, current, href }: { sports: Sport[]; current: Sport; href: (s: Sport) => string }) {
  if (sports.length < 2) return null;
  return (
    <div className="row" style={{ margin: '12px 0' }}>
      {sports.map((s) => (
        <Link key={s} href={href(s)} className={`button small${s === current ? '' : ' secondary'}`} aria-current={s === current ? 'page' : undefined}>{s}</Link>
      ))}
    </div>
  );
}

export const POSITION_FILTERS: Record<Sport, string[]> = {
  NBA: ['All', 'G', 'F', 'C'],
  WNBA: ['All', 'G', 'F', 'C'],
  NHL: ['All', 'C', 'LW', 'RW', 'D', 'G'],
  NFL: ['All'],
  MLB: ['All'],
};

/** Picks the sport a page shows: the one asked for, else a live draft's, else the first. */
export function pickSport(sports: Sport[], asked: string | undefined, fallback?: Sport): Sport {
  return sports.find((s) => s === asked) ?? (fallback && sports.includes(fallback) ? fallback : sports[0]!);
}
