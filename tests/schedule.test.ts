import { describe, expect, it } from 'vitest';
import { isDue, latestSlot } from '@/scraper/schedule';

const kst = (s: string) => new Date(`${s}:00+09:00`);
const never = { okAt: null, anyAt: null };

describe('latestSlot', () => {
  it('is the last slot that has begun, reaching back to yesterday before 06:00', () => {
    expect(latestSlot(kst('2026-12-23T05:59'))).toEqual(kst('2026-12-22T17:00'));
    expect(latestSlot(kst('2026-12-23T06:00'))).toEqual(kst('2026-12-23T06:00'));
    expect(latestSlot(kst('2026-12-23T16:59'))).toEqual(kst('2026-12-23T11:00'));
    expect(latestSlot(kst('2026-12-23T23:30'))).toEqual(kst('2026-12-23T17:00'));
  });
});

describe('isDue', () => {
  it('runs when nothing has run yet', () => {
    expect(isDue(kst('2026-12-23T06:23'), never)).toBe(true);
  });

  it('scrapes a slot once', () => {
    const morning = kst('2026-12-23T06:23');
    expect(isDue(kst('2026-12-23T10:23'), { okAt: morning, anyAt: morning })).toBe(false);
    expect(isDue(kst('2026-12-23T11:23'), { okAt: morning, anyAt: morning })).toBe(true);
  });

  it('retries a failed run, but not every hour', () => {
    const last = { okAt: kst('2026-12-22T17:23'), anyAt: kst('2026-12-23T06:23') };
    expect(isDue(kst('2026-12-23T07:23'), last)).toBe(false);
    expect(isDue(kst('2026-12-23T09:23'), last)).toBe(true);
  });
});
