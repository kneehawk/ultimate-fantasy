import type { LeagueSettings, ScoringRules, Sport, StatLine } from './types';
import { SPORTS } from './types';

/** Fantasy points for one stat line. Stats without a rule score zero. */
export function fantasyPoints(stats: StatLine, rules: ScoringRules): number {
  let total = 0;
  for (const [stat, value] of Object.entries(stats)) total += value * (rules[stat] ?? 0);
  return Math.round(total * 100) / 100;
}

/** Raw weekly points per sport for one team. A sport with no games is absent. */
export type SportTotals = Partial<Record<Sport, number>>;

/**
 * Turns each team's raw per-sport totals for one week into a single score.
 *
 * zscore (default): each sport's totals are standardized across the league for
 * that week, so the best NHL week and the best MLB week are worth about the same.
 * The weighted mean z is mapped to 100 + 15z so scores read like ratings.
 * Sports nobody played this week are skipped, and the remaining weights are
 * rescaled, so a baseball-only week still produces normal-looking scores.
 *
 * multiplier: raw points times each sport's weight, summed.
 */
export function weeklyTeamScores(
  totals: Record<string, SportTotals>,
  settings: Pick<LeagueSettings, 'sports' | 'normalization'>,
): Record<string, number> {
  const teams = Object.keys(totals);
  const scores: Record<string, number> = Object.fromEntries(teams.map((t) => [t, 0]));
  const enabled = SPORTS.filter((s) => settings.sports[s].enabled);

  if (settings.normalization === 'multiplier') {
    for (const t of teams) {
      let sum = 0;
      for (const s of enabled) sum += (totals[t]?.[s] ?? 0) * settings.sports[s].weight;
      scores[t] = round2(sum);
    }
    return scores;
  }

  const active = enabled.filter((s) => teams.some((t) => totals[t]?.[s] !== undefined));
  const weightSum = active.reduce((acc, s) => acc + settings.sports[s].weight, 0);
  if (weightSum === 0) return Object.fromEntries(teams.map((t) => [t, 100]));

  const weighted: Record<string, number> = Object.fromEntries(teams.map((t) => [t, 0]));
  for (const s of active) {
    const values = teams.map((t) => totals[t]?.[s] ?? 0);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    const sd = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / values.length);
    const w = settings.sports[s].weight / weightSum;
    for (const t of teams) {
      const z = sd === 0 ? 0 : ((totals[t]?.[s] ?? 0) - mean) / sd;
      weighted[t] = (weighted[t] ?? 0) + w * z;
    }
  }
  for (const t of teams) scores[t] = round2(100 + 15 * (weighted[t] ?? 0));
  return scores;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
