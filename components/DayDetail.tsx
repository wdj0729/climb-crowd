import { busiestTime, crewCount, isUntimed, type DayBucket } from '@/lib/crowd';
import { kstTime } from '@/lib/time';
import type { WeekMeetup } from '@/lib/types';

const SOURCE_LABEL = { somoim: '소모임', daangn: '당근' } as const;

function Row({ m, dim, over = false }: { m: WeekMeetup; dim: boolean; over?: boolean }) {
  const headcount = m.capacity == null ? `${m.participants}명` : `${m.participants}/${m.capacity}명`;
  return (
    <li data-dim={dim} className={`border-t border-black/10 dark:border-white/15 ${dim ? 'opacity-45' : ''}`}>
      <a href={m.url} target="_blank" rel="noreferrer" className="block py-2 hover:bg-black/5 dark:hover:bg-white/10">
        <span className="block text-sm font-medium">{`${over ? '끝남 · ' : ''}${isUntimed(m) ? '시간 미정' : kstTime(new Date(m.startsAt))} · ${m.groupName || m.title} · ${headcount} · ${SOURCE_LABEL[m.source]}`}</span>
        <span className="block truncate text-xs opacity-60">{m.title}</span>
      </a>
    </li>
  );
}

/** Whether the day's crews are there together, which the day's total alone doesn't tell. */
function overlapText(meetups: WeekMeetup[]): string | null {
  const busiest = busiestTime(meetups);
  if (!busiest || crewCount(meetups.filter((m) => m.participants > 0)) < 2) return null;
  return busiest.crews > 1
    ? `${busiest.start}~${busiest.end}에 ${busiest.crews}팀이 겹쳐요 · ${busiest.people}명`
    : `팀끼리 겹치지 않아요 · 가장 많을 때 ${busiest.people}명`;
}

/** `label` names the day: 오늘, 월요일. */
export function DayDetail({ label, bucket }: { label: string; bucket: DayBucket }) {
  const count = bucket.inWindow.length + bucket.untimed.length + bucket.outOfWindow.length + bucket.over.length;
  // The lines above already say there are no meetups.
  if (!count) return null;
  const overlap = overlapText(bucket.inWindow);
  return (
    <section className="mt-4">
      <h3 className="text-[13px] font-bold">
        {`${label} 정모 ${count}개`}
        {overlap && (
          <>
            {' · '}
            <span>{overlap}</span>
          </>
        )}
      </h3>
      <ul className="mt-1">
        {bucket.inWindow.map((m) => <Row key={m.id} m={m} dim={false} />)}
        {bucket.untimed.map((m) => <Row key={m.id} m={m} dim={false} />)}
        {bucket.outOfWindow.map((m) => <Row key={m.id} m={m} dim />)}
        {bucket.over.map((m) => <Row key={m.id} m={m} dim over />)}
      </ul>
      {overlap && <p className="text-xs opacity-60">한 팀이 2시간씩 머문다고 보고 계산했어요.</p>}
    </section>
  );
}
