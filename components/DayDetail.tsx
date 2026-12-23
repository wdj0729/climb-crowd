import { busiestTime, crewCount, isUntimed, type DayBucket } from '@/lib/crowd';
import { kstMinutesOfDay } from '@/lib/time';
import type { WeekMeetup } from '@/lib/types';

const SOURCE_LABEL = { somoim: '소모임', daangn: '당근' } as const;

function hhmm(iso: string): string {
  const m = kstMinutesOfDay(new Date(iso));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function Row({ m, dim, over = false }: { m: WeekMeetup; dim: boolean; over?: boolean }) {
  const headcount = m.capacity == null ? `${m.participants}명` : `${m.participants}/${m.capacity}명`;
  return (
    <li data-dim={dim} className={dim ? 'opacity-45' : ''}>
      <a href={m.url} target="_blank" rel="noreferrer" className="block rounded-lg px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/10">
        <span className="block text-sm font-medium">{`${over ? '끝남 · ' : ''}${isUntimed(m) ? '시간 미정' : hhmm(m.startsAt)} · ${m.groupName || m.title} · ${headcount} · ${SOURCE_LABEL[m.source]}`}</span>
        <span className="block truncate text-xs opacity-60">{m.title}</span>
      </a>
    </li>
  );
}

/** Whether the day's crews are there together, which the day's total alone doesn't tell. */
function Overlap({ meetups }: { meetups: WeekMeetup[] }) {
  const busiest = busiestTime(meetups);
  if (!busiest || crewCount(meetups.filter((m) => m.participants > 0)) < 2) return null;
  return (
    <div className="mt-2 px-2">
      <p className="text-sm font-medium">
        {busiest.crews > 1
          ? `${busiest.start}~${busiest.end}에 ${busiest.crews}팀이 겹쳐요 · ${busiest.people}명`
          : `팀끼리 겹치지 않아요 · 가장 많을 때 ${busiest.people}명`}
      </p>
      <p className="text-xs opacity-60">한 팀이 2시간씩 머문다고 보고 계산했어요.</p>
    </div>
  );
}

export function DayDetail({ bucket }: { bucket: DayBucket }) {
  // The panel above already says there are no meetups.
  if (!bucket.inWindow.length && !bucket.outOfWindow.length && !bucket.untimed.length && !bucket.over.length) return null;
  return (
    <>
      <Overlap meetups={bucket.inWindow} />
      <ul className="mt-2 space-y-0.5">
        {bucket.inWindow.map((m) => <Row key={m.id} m={m} dim={false} />)}
        {bucket.untimed.map((m) => <Row key={m.id} m={m} dim={false} />)}
        {bucket.outOfWindow.map((m) => <Row key={m.id} m={m} dim />)}
        {bucket.over.map((m) => <Row key={m.id} m={m} dim over />)}
      </ul>
    </>
  );
}
