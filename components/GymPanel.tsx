import { DayDetail } from '@/components/DayDetail';
import type { GymPoint } from '@/components/GymMap';
import { pill } from '@/components/pill';
import { ShareButton } from '@/components/ShareButton';
import { WeekBars } from '@/components/WeekBars';
import { LEVEL_NAMES, type DayBucket } from '@/lib/crowd';
import { totalLabel, usualLabel, weekdayName } from '@/lib/labels';
import { gymPath } from '@/lib/link';

/** One gym's day and week, shown under the map in place of the list. */
export function GymPanel(props: {
  gym: GymPoint;
  naverUrl: string;
  /** The picked day, and what to call it. */
  date: string;
  dayName: string;
  /** The gym's days this week, and the usual headcount for each. */
  buckets: DayBucket[];
  usual: (number | null)[];
  busyThreshold: number;
  onSelectDay(date: string): void;
  onToggleFavorite(): void;
  onClose(): void;
}) {
  const { gym, date } = props;
  const index = props.buckets.findIndex((b) => b.date === date);
  const bucket = props.buckets[index] as DayBucket | undefined;
  const usual = props.usual[index];
  return (
    <section>
      <header>
        <div className="-mr-2 flex items-center justify-between">
          <button type="button" onClick={props.onClose} aria-label="목록" className={`${pill} text-[13px]`}>
            ‹ 목록
          </button>
          <button
            type="button"
            onClick={props.onToggleFavorite}
            aria-pressed={gym.favorite}
            aria-label={`${gym.name} 즐겨찾기`}
            className="flex size-11 items-center justify-center text-xl"
          >
            {gym.favorite ? '★' : '☆'}
          </button>
        </div>
        <h2 className="text-lg font-bold">{gym.name}</h2>
      </header>
      <p className={`text-sm font-semibold tabular-nums ${gym.level === 'busy' ? 'text-accent' : ''}`}>
        {gym.level !== 'none' && `${LEVEL_NAMES[gym.level]} · `}
        {totalLabel(gym.total, bucket)}
      </p>
      {usual != null && <p className="text-xs opacity-70">{usualLabel(date, usual, gym.total)}</p>}
      {gym.rental && <p className="mt-1 text-xs font-medium">대관 일정이 있어요. 이용할 수 있는지 암장에 확인해 보세요.</p>}
      {bucket && <DayDetail label={props.dayName} bucket={bucket} />}
      <h3 className="mb-1 mt-4 text-[13px] font-bold">이번 주</h3>
      <WeekBars buckets={props.buckets} usual={props.usual} busyThreshold={props.busyThreshold} selected={date} onSelect={props.onSelectDay} />
      <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
        <ShareButton
          title={`${gym.name} ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${weekdayName(date)})`}
          path={gymPath(gym.id, date)}
          className={pill}
        />
        <a href={props.naverUrl} target="_blank" rel="noreferrer" className={pill}>
          네이버지도
        </a>
      </div>
    </section>
  );
}
