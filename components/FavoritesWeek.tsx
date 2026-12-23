import { busiestTime, type DayBucket } from '@/lib/crowd';
import { dayLabel } from './DayTabs';
import { WeekBars } from './WeekBars';

export interface GymWeek {
  id: string;
  name: string;
  buckets: DayBucket[];
  usual: (number | null)[];
}

/** Days when different crews together reach the busy threshold; smaller overlaps are only told on the day itself. */
function crowdedOverlaps(buckets: DayBucket[], busyThreshold: number): string[] {
  return buckets.flatMap((b, i) => {
    const t = busiestTime(b.inWindow);
    return t && t.crews > 1 && t.people >= busyThreshold ? [`${dayLabel(b.date, i)} ${t.start}~${t.end} ${t.crews}팀 겹침 · ${t.people}명`] : [];
  });
}

/** Every favourite gym's week on one screen; tapping a day opens it on the map. */
export function FavoritesWeek(props: {
  gyms: GymWeek[];
  busyThreshold: number;
  onSelect(gymId: string, date: string): void;
}) {
  return (
    <div className="space-y-3">
      <ul aria-label="막대 설명" className="flex flex-wrap gap-x-3 gap-y-1 text-xs opacity-80">
        <li><span className="mr-1 inline-block size-2.5 rounded-sm bg-[#e4572e]" />붐빔 {props.busyThreshold}명+</li>
        <li><span className="mr-1 inline-block size-2.5 rounded-sm bg-[#f8a03a]" />보통 {Math.ceil(props.busyThreshold / 2)}명+</li>
        <li><span className="mr-1 inline-block size-2.5 rounded-sm bg-[#3a9d7e]" />여유</li>
        <li><span className="mr-1 inline-block h-0.5 w-3 bg-[var(--foreground)] align-middle opacity-60" />평소</li>
        <li><span className="mr-1 inline-block size-2.5 rounded-sm bg-[#f8a03a] opacity-50" />흐린 막대는 신청이 모이는 중</li>
      </ul>
      {props.gyms.map((g) => (
        <section key={g.id} aria-label={g.name} className="rounded-2xl border border-black/10 p-3 dark:border-white/15">
          <h3 className="mb-1 px-1 text-sm font-semibold">{g.name}</h3>
          <WeekBars buckets={g.buckets} usual={g.usual} busyThreshold={props.busyThreshold} onSelect={(date) => props.onSelect(g.id, date)} />
          {crowdedOverlaps(g.buckets, props.busyThreshold).map((line) => (
            <p key={line} className="mt-1 px-1 text-xs font-medium text-[#e4572e]">{line}</p>
          ))}
        </section>
      ))}
    </div>
  );
}
