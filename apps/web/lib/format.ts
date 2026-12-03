const fmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** "Dec 4" from an ISO date. */
export const shortDate = (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`));
export const range = (a: string, b: string) => `${shortDate(a)} – ${shortDate(b)}`;
export const pts = (n: number | undefined) => (n ?? 0).toFixed(1);
export const pos = (p: string[]) => p.join('/') || '—';
