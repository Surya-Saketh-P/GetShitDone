import { describe, expect, it } from 'vitest';
import { addDaysToDateString, getEffectiveDate } from '../utils/date';

describe('Day boundary and date utilities (PRD §5)', () => {
  it('treats 01:30 AM local as previous day when dayBoundary=4', () => {
    const lateNight = new Date(2026, 11, 8, 1, 30, 0); // Dec 8, 01:30 AM local
    expect(getEffectiveDate(4, lateNight)).toBe('2026-12-07');
  });

  it('switches to new day at 04:05 AM local when dayBoundary=4', () => {
    const morning = new Date(2026, 11, 8, 4, 5, 0); // Dec 8, 04:05 AM local
    expect(getEffectiveDate(4, morning)).toBe('2026-12-08');
  });

  it('adds days reliably across month boundaries', () => {
    expect(addDaysToDateString('2026-12-31', 1)).toBe('2027-01-01');
  });
});
