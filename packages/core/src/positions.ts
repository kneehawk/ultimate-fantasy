import type { Sport } from './types';

/**
 * Which roster slots a player with the given feed positions can fill.
 * Feeds are coarse (basketball players are G, F, C, G-F or F-C), so a "G" can
 * play PG, SG or G, a hockey LW or RW can play W, and UTIL, BN and IR take anyone.
 */
const HOOPS: Record<string, string[]> = {
  PG: ['PG', 'G'], SG: ['SG', 'G'], SF: ['SF', 'F'], PF: ['PF', 'F'], C: ['C'],
  G: ['G', 'PG', 'SG'], F: ['F', 'SF', 'PF'],
};

/** Splits a feed position like "G-F" or "F/C" into its codes. */
export function splitPositions(positions: string[]): string[] {
  return positions.flatMap((p) => p.split(/[-/]/)).map((p) => p.trim().toUpperCase()).filter(Boolean);
}

export function canFillSlot(sport: Sport, slot: string, positions: string[]): boolean {
  if (slot === 'BN' || slot === 'IR' || slot === 'UTIL') return true;
  const codes = splitPositions(positions);
  if (sport === 'NBA' || sport === 'WNBA') return codes.some((c) => (HOOPS[slot] ?? [slot]).includes(c));
  // Hockey: W takes either wing; feeds list wings as LW or RW.
  if (sport === 'NHL' && slot === 'W') return codes.some((c) => c === 'LW' || c === 'RW' || c === 'W');
  return codes.includes(slot);
}

/** Every starting slot code, expanded by count, e.g. { G: 2 } gives ['G', 'G']. */
export function slotList(starters: Record<string, number>): string[] {
  return Object.entries(starters).flatMap(([slot, n]) => Array<string>(n).fill(slot));
}

/**
 * Fills starting slots greedily from players in pick order, most specific slot
 * first, so a freshly drafted roster gets a sensible default lineup. Players
 * left over go to the bench.
 */
export function autoLineup<T extends { id: string; positions: string[] }>(
  sport: Sport,
  starters: Record<string, number>,
  players: T[],
): Map<string, string> {
  const open = slotList(starters).sort((a, b) => flex(a) - flex(b));
  const out = new Map<string, string>();
  for (const p of players) {
    const i = open.findIndex((s) => canFillSlot(sport, s, p.positions));
    if (i >= 0) {
      out.set(p.id, open[i]!);
      open.splice(i, 1);
    } else out.set(p.id, 'BN');
  }
  return out;
}

const flex = (slot: string) => (slot === 'UTIL' ? 2 : slot === 'G' || slot === 'F' || slot === 'FLEX' ? 1 : 0);
