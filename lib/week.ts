import type { Db } from './db';
import { firstSuccessfulRunAt, lastSuccessfulRunAt, listPastMeetups, listWeekMeetups } from './store';
import { kstDateKey, kstStartOfDay, nextDays } from './time';
import type { UsualPattern, WeekResponse } from './types';
import { buildUsual } from './usual';

const DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const USUAL_DAYS = 8 * 7;

async function getUsual(db: Db, today: Date): Promise<UsualPattern> {
  const first = await firstSuccessfulRunAt(db);
  if (!first) return buildUsual([], today, today);
  // The first day was only partly collected, so counting starts the day after.
  const collectedFrom = kstStartOfDay(kstDateKey(first)).getTime() + DAY_MS;
  const from = new Date(Math.max(today.getTime() - USUAL_DAYS * DAY_MS, collectedFrom));
  return buildUsual(await listPastMeetups(db, from, today), from, today);
}

export async function getWeek(db: Db, now: Date): Promise<WeekResponse> {
  const days = nextDays(now, DAYS);
  const from = kstStartOfDay(days[0]);
  const to = new Date(kstStartOfDay(days[DAYS - 1]).getTime() + DAY_MS);
  const [meetups, last, usual] = await Promise.all([listWeekMeetups(db, from, to), lastSuccessfulRunAt(db), getUsual(db, from)]);
  return { days, lastScrapeAt: last ? last.toISOString() : null, meetups, usual };
}
