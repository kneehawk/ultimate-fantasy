import { describe, expect, it } from 'vitest';
import { addDays, autoLineup, canFillSlot, dateRange, easternDate, enabledSports, leagueSettings } from '../src/index';

describe('canFillSlot', () => {
  it('maps coarse NBA positions to slots', () => {
    expect(canFillSlot('NBA', 'PG', ['G'])).toBe(true);
    expect(canFillSlot('NBA', 'G', ['G-F'])).toBe(true);
    expect(canFillSlot('NBA', 'F', ['G-F'])).toBe(true);
    expect(canFillSlot('NBA', 'C', ['F'])).toBe(false);
    expect(canFillSlot('NBA', 'UTIL', [])).toBe(true);
    expect(canFillSlot('NBA', 'BN', [])).toBe(true);
    expect(canFillSlot('WNBA', 'G', ['G'])).toBe(true);
  });
  it('lets either hockey wing play W', () => {
    expect(canFillSlot('NHL', 'W', ['LW'])).toBe(true);
    expect(canFillSlot('NHL', 'W', ['RW'])).toBe(true);
    expect(canFillSlot('NHL', 'W', ['C'])).toBe(false);
    expect(canFillSlot('NHL', 'G', ['G'])).toBe(true);
  });
});

describe('autoLineup', () => {
  it('fills specific slots before UTIL and benches the rest', () => {
    const ps = [
      { id: 'a', positions: ['G'] }, { id: 'b', positions: ['G'] }, { id: 'c', positions: ['G'] },
      { id: 'd', positions: ['C'] }, { id: 'e', positions: ['C'] },
    ];
    const l = autoLineup('NBA', { G: 2, C: 1, UTIL: 1 }, ps);
    expect([...l.values()]).toEqual(['G', 'G', 'UTIL', 'C', 'BN']);
  });
});

describe('dates', () => {
  it('uses US Eastern calendar days', () => {
    expect(easternDate(new Date('2026-12-04T03:00:00Z'))).toBe('2026-12-03');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dateRange('2026-12-30', '2027-01-01')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});

describe('leagueSettings', () => {
  it('enables one sport and scores raw points', () => {
    const s = leagueSettings('L', ['NBA'], 8, '2026-12-04', '2027-04-11');
    expect(Object.entries(s.sports).filter(([, v]) => v.enabled).map(([k]) => k)).toEqual(['NBA']);
    expect(s.normalization).toBe('multiplier');
    expect(s.sports.NBA.roster.starters).toEqual({ G: 2, F: 2, C: 1, UTIL: 3 });
  });
});
