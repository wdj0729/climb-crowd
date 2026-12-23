import type { DayBucket } from '@/lib/crowd';
import { headcount, isRental, isStillFilling } from '@/lib/crowd';
import { isDayOff } from '@/lib/holidays';
import { dayLabel, weekdayName } from './DayTabs';

function allMeetups(b: DayBucket) {
  return [...b.inWindow, ...b.untimed, ...b.outOfWindow];
}

function describe(b: DayBucket, usual: number | null): string {
  const parts = [`${Number(b.date.slice(8))}일 ${weekdayName(b.date)}요일`];
  if (b.total > 0) parts.push(`${b.total}명`);
  if (b.untimed.length) parts.push(`시간 미정 ${headcount(b.untimed)}명`);
  if (b.total === 0 && !b.untimed.length) parts.push('이 시간대 정모 인원 없음');
  if (usual != null) parts.push(`평소 ${Math.round(usual)}명`);
  if (allMeetups(b).some(isRental)) parts.push('대관 있음');
  return parts.join(', ');
}

/**
 * One gym's week as seven bars. Every gym uses the same scale (full height = twice the busy threshold, taller
 * bars are cut off there) so gyms can be compared; the exact number is always written above the bar.
 */
export function WeekBars(props: {
  buckets: DayBucket[];
  usual: (number | null)[];
  busyThreshold: number;
  selected?: string | null;
  onSelect(date: string): void;
}) {
  const height = (n: number) => `${Math.min(n / (props.busyThreshold * 2), 1) * 100}%`;
  return (
    <div className="flex gap-1">
      {props.buckets.map((b, i) => {
        const usual = props.usual[i];
        const label = describe(b, usual);
        const selected = props.selected === b.date;
        return (
          <button
            key={b.date}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={props.selected === undefined ? undefined : selected}
            onClick={() => props.onSelect(b.date)}
            className={`flex min-w-0 flex-1 flex-col items-center justify-end rounded-lg pb-1 pt-1 hover:bg-black/5 dark:hover:bg-white/10 ${
              selected ? 'bg-black/5 dark:bg-white/10' : ''
            }`}
          >
            {allMeetups(b).some(isRental) && <span className="text-[10px] leading-3 opacity-70">대관</span>}
            <span className={`text-xs tabular-nums ${b.total >= props.busyThreshold ? 'font-bold' : 'opacity-70'}`}>
              {b.total > 0 ? b.total : b.untimed.length ? '?' : '–'}
            </span>
            <span className="relative flex h-12 w-full items-end justify-center border-b border-black/20 dark:border-white/25">
              <span
                className={`w-1/2 max-w-6 rounded-t ${b.total >= props.busyThreshold ? 'bg-[#e4572e]' : 'bg-[#f8a03a]'} ${isStillFilling(i) ? 'opacity-50' : ''}`}
                style={{ height: height(b.total) }}
              />
              {usual != null && Math.round(usual) > 0 && (
                <span className="absolute inset-x-1 h-0.5 bg-[var(--foreground)] opacity-60" style={{ bottom: height(usual) }} />
              )}
            </span>
            <span className={`mt-0.5 text-[11px] ${isDayOff(b.date) ? 'text-[#e4572e]' : ''}`}>{dayLabel(b.date, i)}</span>
          </button>
        );
      })}
    </div>
  );
}
