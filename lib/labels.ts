import { crewCount, headcount, type DayBucket } from './crowd';
import { kstDateKey, kstTime } from './time';
import { isAboveUsual } from './usual';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function weekdayName(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

export function dayLabel(date: string, index: number): string {
  return index === 0 ? '오늘' : weekdayName(date);
}

/** Never a bare "0명" for a day without crews: that would read as an empty gym. */
export function totalLabel(total: number, bucket: DayBucket | undefined): string {
  const untimed = bucket?.untimed.length ? `시간 미정 ${headcount(bucket.untimed)}명` : '';
  if (total > 0 || bucket?.inWindow.length) return untimed ? `${total}명 + ${untimed}` : `${total}명`;
  if (untimed) return untimed;
  if (!bucket?.outOfWindow.length) return bucket?.over.length ? '오늘 정모 끝남' : '등록된 정모 없음';
  const early = headcount(bucket.outOfWindow);
  return early > 0 ? `이른 시간에만 ${early}명` : '이 시간대 정모 없음';
}

export function usualLabel(date: string, usual: number, total: number): string {
  const day = `평소 ${weekdayName(date)}요일`;
  if (Math.round(usual) === 0) return `${day}에는 정모가 거의 없어요`;
  return `${day} 정모 평균 ${Math.round(usual)}명${isAboveUsual(total, usual) ? ' · 평소보다 많아요' : ''}`;
}

export function scrapedLabel(iso: string | null): string {
  if (!iso) return '아직 수집 전';
  const d = new Date(iso);
  const [, mo, day] = kstDateKey(d).split('-').map(Number);
  return `마지막 수집: ${mo}/${day} ${kstTime(d)}`;
}

/** A gym's line in the list: when its crews come, or why there is no headcount. */
export function rowDetail(p: { total: number; untimed: number; rental: boolean }, bucket: DayBucket | undefined, usual: number | null): string {
  const parts: string[] = [];
  if (bucket && p.total > 0) {
    const coming = bucket.inWindow.filter((m) => m.participants > 0);
    const times = [...new Set(coming.map((m) => kstTime(new Date(m.startsAt))))].sort();
    parts.push(times.slice(0, 3).join(', ') + (times.length > 3 ? ' 외' : ''), `${crewCount(coming)}팀`);
    if (isAboveUsual(p.total, usual)) parts.push('평소보다 많아요');
    if (p.untimed > 0) parts.push(`시간 미정 ${p.untimed}명`);
  } else {
    parts.push(totalLabel(p.total, bucket));
  }
  if (p.rental) parts.push('대관 있음');
  return parts.join(' · ');
}
