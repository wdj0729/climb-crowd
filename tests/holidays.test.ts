import { describe, expect, it } from 'vitest';
import { isDayOff, isHoliday } from '@/lib/holidays';

describe('holidays', () => {
  it('knows holidays and their substitute days', () => {
    expect(isHoliday('2026-12-25')).toBe(true);
    expect(isHoliday('2027-02-09')).toBe(true); // 설날 대체공휴일
    expect(isHoliday('2027-07-19')).toBe(true); // 제헌절 대체공휴일
    expect(isHoliday('2026-12-24')).toBe(false);
  });

  it('counts weekends and holidays as days off', () => {
    expect(isDayOff('2026-12-25')).toBe(true); // Friday
    expect(isDayOff('2026-12-26')).toBe(true); // Saturday
    expect(isDayOff('2026-12-28')).toBe(false);
  });
});
