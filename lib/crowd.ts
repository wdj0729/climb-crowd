import { isDayOff } from './holidays';
import { kstDateKey, kstMinutesOfDay } from './time';
import type { WeekMeetup } from './types';

/** Nobody posts when they leave, so every meetup is taken to last this long. */
const STAY_MINUTES = 120;

export interface TimeWindow {
  weekdayStart: string; // 'HH:MM'
  weekendStart: string; // weekends and public holidays
}

export interface DayBucket {
  date: string;
  total: number;
  inWindow: WeekMeetup[];
  outOfWindow: WeekMeetup[];
  /** No set time, so they may or may not fall in the window; kept out of the total. */
  untimed: WeekMeetup[];
  /** Already finished, so nobody is there any more; kept out of the total. */
  over: WeekMeetup[];
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function windowStartMinutes(dateKey: string, w: TimeWindow): number {
  return toMinutes(isDayOff(dateKey) ? w.weekendStart : w.weekdayStart);
}

/** A meetup counts when it starts at or after the day's window start (KST). */
export function inWindow(startsAt: Date, w: TimeWindow): boolean {
  return kstMinutesOfDay(startsAt) >= windowStartMinutes(kstDateKey(startsAt), w);
}

/** Somoim stores a meetup without a set time as midnight. */
export function isUntimed(m: Pick<WeekMeetup, 'source' | 'startsAt'>): boolean {
  return m.source === 'somoim' && kstMinutesOfDay(new Date(m.startsAt)) === 0;
}

/** The gym (or part of it) is rented out, so it may not be open to others. */
export function isRental(m: Pick<WeekMeetup, 'title'>): boolean {
  return /대관(?!령)/.test(m.title);
}

export function hasRental(b: DayBucket): boolean {
  return [...b.inWindow, ...b.untimed, ...b.outOfWindow, ...b.over].some(isRental);
}

/** A gym selling lessons through a group (초보클라이밍 강습모임), not a crew coming to climb. */
export function isLesson(m: Pick<WeekMeetup, 'title'>): boolean {
  return /강습\s*(모임|반|수업)|체험\s*수업/.test(m.title);
}

/** Crews post and fill meetups a few days ahead, so counts from the fourth day on are still growing. */
export function isStillFilling(dayIndex: number): boolean {
  return dayIndex >= 3;
}

export function headcount(meetups: WeekMeetup[]): number {
  return meetups.reduce((n, m) => n + m.participants, 0);
}

/** With `now`, meetups that are over by then are set apart. */
export function dayBuckets(meetups: WeekMeetup[], gymId: string, days: string[], w: TimeWindow, now?: number): DayBucket[] {
  const byDate = new Map<string, DayBucket>(
    days.map((date) => [date, { date, total: 0, inWindow: [], outOfWindow: [], untimed: [], over: [] }]),
  );
  const sorted = meetups
    .filter((m) => m.gymId === gymId)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (const m of sorted) {
    const startsAt = new Date(m.startsAt);
    const bucket = byDate.get(kstDateKey(startsAt));
    if (!bucket) continue;
    if (now !== undefined && !isUntimed(m) && startsAt.getTime() + STAY_MINUTES * 60_000 <= now) {
      bucket.over.push(m);
    } else if (inWindow(startsAt, w)) {
      bucket.inWindow.push(m);
      bucket.total += m.participants;
    } else if (isUntimed(m)) {
      bucket.untimed.push(m);
    } else {
      bucket.outOfWindow.push(m);
    }
  }
  return days.map((d) => byDate.get(d)!);
}

const DAY_MINUTES = 24 * 60;

export interface BusiestTime {
  start: string; // 'HH:MM'
  end: string;
  crews: number;
  people: number;
}

function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Different crews among the meetups; a crew's page URL is the same for all of its meetups. */
export function crewCount(meetups: WeekMeetup[]): number {
  return new Set(meetups.map((m) => m.url)).size;
}

/** When most people of one day's meetups are at the gym at once; null when nobody signed up for a set time. */
export function busiestTime(meetups: WeekMeetup[]): BusiestTime | null {
  const stays = meetups
    .filter((m) => m.participants > 0 && !isUntimed(m))
    .map((m) => ({ m, start: kstMinutesOfDay(new Date(m.startsAt)) }))
    .sort((a, b) => a.start - b.start);
  let best: BusiestTime | null = null;
  // The headcount only grows when a crew arrives, so the fullest moment is one of the start times.
  for (const { start } of stays) {
    const there = stays.filter((s) => s.start <= start && start < s.start + STAY_MINUTES);
    const people = headcount(there.map((s) => s.m));
    if (best && people <= best.people) continue;
    const end = Math.min(DAY_MINUTES, ...there.map((s) => s.start + STAY_MINUTES));
    best = { start: hhmm(start), end: hhmm(end), crews: crewCount(there.map((s) => s.m)), people };
  }
  return best;
}

/** 'none': no crew signed up, which says nothing about other visitors. 'filling': too early to tell. */
export type CrowdLevel = 'busy' | 'normal' | 'quiet' | 'filling' | 'none';

export const LEVEL_NAMES: Partial<Record<CrowdLevel, string>> = { busy: '붐빔', normal: '보통', quiet: '여유', filling: '모이는 중' };

/** How crowded crews make a day, by the most people there at once rather than the day's total. */
export function crowdLevel(bucket: DayBucket, busyThreshold: number, dayIndex: number): CrowdLevel {
  if (bucket.total === 0) return 'none';
  const people = busiestTime(bucket.inWindow)?.people ?? bucket.total;
  if (people >= busyThreshold) return 'busy';
  if (isStillFilling(dayIndex)) return 'filling';
  return people >= busyThreshold / 2 ? 'normal' : 'quiet';
}
