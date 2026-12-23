import { kstDateKey, kstFromParts } from '@/lib/time';

// GitHub starts scheduled runs hours late, so the workflow triggers hourly and this decides whether to scrape.
// Each slot is scraped once, by whichever trigger arrives first after it begins.
const SLOT_HOURS_KST = [6, 11, 17];
const HOUR_MS = 60 * 60 * 1000;
/** Also keeps a failing site from being retried every hour. */
const MIN_GAP_MS = 3 * HOUR_MS;

export function latestSlot(now: Date): Date {
  const slotsOn = (d: Date) => {
    const [y, mo, day] = kstDateKey(d).split('-').map(Number);
    return SLOT_HOURS_KST.map((h) => kstFromParts(y, mo, day, h, 0));
  };
  const slots = [...slotsOn(new Date(now.getTime() - 24 * HOUR_MS)), ...slotsOn(now)];
  return slots.filter((s) => s <= now).at(-1)!;
}

export function isDue(now: Date, last: { okAt: Date | null; anyAt: Date | null }): boolean {
  if (last.anyAt && now.getTime() - last.anyAt.getTime() < MIN_GAP_MS) return false;
  return !last.okAt || last.okAt < latestSlot(now);
}
