import { describe, expect, it } from 'vitest';
import { kstStartOfDay } from '@/lib/time';
import { buildUsual, isAboveUsual, usualCrowd } from '@/lib/usual';

const w = { weekdayStart: '18:00', weekendStart: '14:00' };
const at = (s: string, participants: number, gymId = 'a') => ({ gymId, startsAt: new Date(`${s}:00+09:00`), participants });

// Four weeks, Mon 11/30 to Sun 12/27; Fri 12/25 is a holiday.
const FROM = kstStartOfDay('2026-11-30');
const TO = kstStartOfDay('2026-12-28');

describe('usual crowd', () => {
  const usual = buildUsual([
    at('2026-12-02T19:00', 10), // Wed
    at('2026-12-09T19:00', 6), // Wed
    at('2026-12-09T20:00', 4), // Wed
    at('2026-12-09T13:00', 50), // Wed, before the window
    at('2026-12-25T19:00', 40), // Fri, holiday
    at('2026-12-04T19:00', 9), // Fri
    at('2026-11-29T19:00', 99), // before the period
  ], FROM, TO);

  it('counts observed days per weekday without holidays', () => {
    expect(usual.days).toEqual([4, 4, 4, 4, 4, 3, 4]);
  });

  it('averages over every observed day, including days without a meetup', () => {
    expect(usualCrowd(usual, 'a', '2026-12-30', w)).toBe(5); // (10 + 6 + 4) / 4 Wednesdays
    expect(usualCrowd(usual, 'a', '2027-01-08', w)).toBe(3); // 9 / 3 Fridays
    expect(usualCrowd(usual, 'b', '2026-12-30', w)).toBe(0);
  });

  it("follows the user's time window", () => {
    expect(usualCrowd(usual, 'a', '2026-12-30', { ...w, weekdayStart: '12:00' })).toBe(17.5);
  });

  it('says nothing for holidays, short histories and old responses', () => {
    expect(usualCrowd(usual, 'a', '2027-01-01', w)).toBeNull();
    expect(usualCrowd(buildUsual([], kstStartOfDay('2026-12-14'), TO), 'a', '2026-12-30', w)).toBeNull();
    expect(usualCrowd(undefined, 'a', '2026-12-30', w)).toBeNull();
  });

  it('flags only clearly larger crowds', () => {
    expect(isAboveUsual(15, 8)).toBe(true);
    expect(isAboveUsual(11, 8)).toBe(false);
    expect(isAboveUsual(4, 1)).toBe(false);
    expect(isAboveUsual(50, null)).toBe(false);
  });
});
