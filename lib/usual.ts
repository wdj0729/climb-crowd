import { windowStartMinutes, type TimeWindow } from './crowd';
import { isHoliday } from './holidays';
import { kstDateKey, kstMinutesOfDay, kstStartOfDay } from './time';
import type { UsualPattern } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Fewer observed days than this is too little to call anything "usual". */
const MIN_DAYS = 3;

export interface PastMeetup {
  gymId: string;
  startsAt: Date;
  participants: number;
}

function dayOfWeek(dateKey: string): number {
  return new Date(`${dateKey}T00:00:00Z`).getUTCDay();
}

/** Sums past meetups by gym, weekday and start time over [from, to). Holidays aren't usual days, so they are left out. */
export function buildUsual(past: PastMeetup[], from: Date, to: Date): UsualPattern {
  const days = [0, 0, 0, 0, 0, 0, 0];
  for (let t = kstStartOfDay(kstDateKey(from)).getTime(); t < to.getTime(); t += DAY_MS) {
    const date = kstDateKey(new Date(t));
    if (!isHoliday(date)) days[dayOfWeek(date)]++;
  }

  const sums = new Map<string, Map<string, [number, number, number]>>();
  for (const m of past) {
    const date = kstDateKey(m.startsAt);
    if (m.startsAt < from || m.startsAt >= to || isHoliday(date)) continue;
    const dow = dayOfWeek(date);
    const minute = kstMinutesOfDay(m.startsAt);
    const slots = sums.get(m.gymId) ?? new Map<string, [number, number, number]>();
    sums.set(m.gymId, slots);
    const slot = slots.get(`${dow}:${minute}`);
    if (slot) slot[2] += m.participants;
    else slots.set(`${dow}:${minute}`, [dow, minute, m.participants]);
  }
  return { days, slots: Object.fromEntries([...sums].map(([gymId, slots]) => [gymId, [...slots.values()]])) };
}

/** Average crew headcount at the gym on that weekday inside the user's time window; null when it can't be told. */
export function usualCrowd(usual: UsualPattern | undefined, gymId: string, date: string, w: TimeWindow): number | null {
  if (!usual || isHoliday(date)) return null;
  const dow = dayOfWeek(date);
  const observed = usual.days[dow];
  if (observed < MIN_DAYS) return null;
  const start = windowStartMinutes(date, w);
  const sum = (usual.slots[gymId] ?? []).filter(([d, minute]) => d === dow && minute >= start).reduce((n, [, , p]) => n + p, 0);
  return sum / observed;
}

/** Only ever says "more than usual": sign-ups for later days are still coming in, so a low number means little. */
export function isAboveUsual(total: number, usual: number | null): boolean {
  return usual != null && total - usual >= 5 && total >= usual * 1.5;
}
