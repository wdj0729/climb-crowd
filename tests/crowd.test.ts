import { describe, expect, it } from 'vitest';
import { busiestTime, crowdLevel, dayBuckets, inWindow, isLesson, isRental } from '@/lib/crowd';
import type { WeekMeetup } from '@/lib/types';

const w = { weekdayStart: '18:00', weekendStart: '14:00' };

let seq = 0;
function m(gymId: string, startsAt: string, participants: number): WeekMeetup {
  seq += 1;
  return { id: `t:${seq}`, source: 'somoim', gymId, title: `m${seq}`, groupName: 'g', startsAt, participants, capacity: null, url: 'u' };
}

const days = ['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29'];

describe('inWindow', () => {
  it('uses the weekday start on weekdays', () => {
    expect(inWindow(new Date('2026-10-22T09:00:00Z'), w)).toBe(true); // Thu 18:00 KST
    expect(inWindow(new Date('2026-10-22T08:59:00Z'), w)).toBe(false); // Thu 17:59 KST
  });

  it('uses the weekend start on weekends', () => {
    expect(inWindow(new Date('2026-10-24T05:00:00Z'), w)).toBe(true); // Sat 14:00 KST
    expect(inWindow(new Date('2026-10-24T04:30:00Z'), w)).toBe(false); // Sat 13:30 KST
  });

  it('uses the weekend start on public holidays', () => {
    expect(inWindow(new Date('2026-12-25T05:00:00Z'), w)).toBe(true); // Fri 14:00 KST, 성탄절
  });
});

describe('isRental', () => {
  it('spots a rented gym in the title', () => {
    expect(isRental({ title: '연말 대관 행사' })).toBe(true);
    expect(isRental({ title: '대관령 볼더링' })).toBe(false);
    expect(isRental({ title: '토요일 정모' })).toBe(false);
  });
});

describe('isLesson', () => {
  it('spots a gym selling lessons', () => {
    expect(isLesson({ title: '초보클라이밍 강습모임' })).toBe(true);
    expect(isLesson({ title: '키즈클라이밍 체험수업(초 1~3학년)' })).toBe(true);
  });

  it('keeps crew meetups that only mention lessons', () => {
    expect(isLesson({ title: '사당 이브클🎅(정환, 강습X)' })).toBe(false);
    expect(isLesson({ title: '강습 끝나고 더클 강남' })).toBe(false);
    expect(isLesson({ title: '신촌 피커스! 신입/초보모임!' })).toBe(false);
  });
});

describe('dayBuckets', () => {
  it('sums in-window meetups for one gym per day', () => {
    const late = m('a', '2026-10-29T11:00:00Z', 12); // Thu 20:00
    const early = m('a', '2026-10-29T10:00:00Z', 10); // Thu 19:00
    const afternoon = m('a', '2026-10-29T06:00:00Z', 8); // Thu 15:00
    const otherGym = m('b', '2026-10-29T10:00:00Z', 30);
    const buckets = dayBuckets([late, afternoon, otherGym, early], 'a', days, w);

    expect(buckets.map((b) => b.date)).toEqual(days);
    const thu = buckets[6];
    expect(thu.total).toBe(22);
    expect(thu.inWindow.map((x) => x.id)).toEqual([early.id, late.id]);
    expect(thu.outOfWindow.map((x) => x.id)).toEqual([afternoon.id]);
    expect(buckets[0].total).toBe(0);
  });

  it('puts a late-UTC meetup on the next KST day', () => {
    const pastMidnight = m('a', '2026-10-24T15:30:00Z', 9); // Sun 00:30 KST
    const buckets = dayBuckets([pastMidnight], 'a', days, w);
    const sun = buckets.find((b) => b.date === '2026-10-25')!;
    expect(sun.outOfWindow.map((x) => x.id)).toEqual([pastMidnight.id]);
    expect(sun.total).toBe(0);
    expect(buckets.find((b) => b.date === '2026-10-24')!.outOfWindow).toEqual([]);
  });

  it('keeps a meetup without a set time apart from the total', () => {
    const untimed = m('a', '2026-10-28T15:00:00Z', 7); // Thu 00:00 KST
    const evening = m('a', '2026-10-29T10:00:00Z', 10); // Thu 19:00
    const daangn: WeekMeetup = { ...m('a', '2026-10-28T15:00:00Z', 4), source: 'daangn' }; // really at midnight
    const thu = dayBuckets([untimed, evening, daangn], 'a', days, w)[6];
    expect(thu.untimed.map((x) => x.id)).toEqual([untimed.id]);
    expect(thu.outOfWindow.map((x) => x.id)).toEqual([daangn.id]);
    expect(thu.total).toBe(10);
  });

  it('counts a meetup without a set time when the window is the whole day', () => {
    const thu = dayBuckets([m('a', '2026-10-28T15:00:00Z', 7)], 'a', days, { ...w, weekdayStart: '00:00' })[6];
    expect(thu.total).toBe(7);
    expect(thu.untimed).toEqual([]);
  });

  it('drops meetups outside the given days', () => {
    const buckets = dayBuckets([m('a', '2026-10-30T10:00:00Z', 5)], 'a', days, w);
    expect(buckets.every((b) => b.inWindow.length === 0 && b.outOfWindow.length === 0)).toBe(true);
  });
});

describe('busiestTime', () => {
  // Each meetup is a different crew unless told otherwise; times are KST on Thu 10/29.
  const at = (hhmm: string, participants: number, url = `u${hhmm}${participants}`): WeekMeetup => ({
    ...m('a', new Date(`2026-10-29T${hhmm}:00+09:00`).toISOString(), participants), url,
  });

  it('finds when crews are there together', () => {
    expect(busiestTime([at('18:30', 9), at('19:00', 3)])).toEqual({ start: '19:00', end: '20:30', crews: 2, people: 12 });
  });

  it('does not add up crews that come at different times', () => {
    expect(busiestTime([at('14:00', 7), at('20:00', 50)])).toEqual({ start: '20:00', end: '22:00', crews: 1, people: 50 });
  });

  it('treats a crew arriving as another leaves as apart', () => {
    expect(busiestTime([at('17:00', 5), at('19:00', 6)])).toMatchObject({ crews: 1, people: 6 });
  });

  it('picks the fullest moment of a chain of meetups', () => {
    expect(busiestTime([at('18:00', 4), at('19:30', 5), at('20:30', 6)])).toEqual({ start: '20:30', end: '21:30', crews: 2, people: 11 });
  });

  it('counts one crew posting two meetups once, with all its people', () => {
    expect(busiestTime([at('19:00', 3, 'same'), at('19:30', 4, 'same')])).toMatchObject({ crews: 1, people: 7 });
  });

  it('ends at midnight at the latest', () => {
    expect(busiestTime([at('23:00', 3)])).toMatchObject({ start: '23:00', end: '24:00' });
  });

  it('ignores meetups nobody has joined', () => {
    expect(busiestTime([at('19:00', 0)])).toBeNull();
    expect(busiestTime([at('19:00', 0), at('19:30', 4)])).toEqual({ start: '19:30', end: '21:30', crews: 1, people: 4 });
  });

  it('ignores meetups without a set time', () => {
    expect(busiestTime([m('a', '2026-10-28T15:00:00Z', 9)])).toBeNull(); // Somoim's midnight
  });
});

describe('crowdLevel', () => {
  const day = '2026-10-29'; // Thu
  const level = (meetups: WeekMeetup[], dayIndex = 0) =>
    crowdLevel(dayBuckets(meetups, 'a', [day], { weekdayStart: '18:00', weekendStart: '14:00' })[0], 10, dayIndex);
  const at = (hhmm: string, participants: number): WeekMeetup => ({
    ...m('a', new Date(`${day}T${hhmm}:00+09:00`).toISOString(), participants), url: `u${hhmm}${participants}`,
  });

  it('is busy from the threshold, normal from half of it, and quiet below', () => {
    expect(level([at('19:00', 10)])).toBe('busy');
    expect(level([at('19:00', 9)])).toBe('normal');
    expect(level([at('19:00', 5)])).toBe('normal');
    expect(level([at('19:00', 4)])).toBe('quiet');
  });

  it('goes by the people there at once, not the total of the day', () => {
    expect(level([at('18:00', 6), at('18:30', 6)])).toBe('busy');
    expect(level([at('18:00', 6), at('21:00', 6)])).toBe('normal');
  });

  it('does not call a day without crews in the window quiet', () => {
    expect(level([])).toBe('none');
    expect(level([at('13:00', 20)])).toBe('none');
    expect(level([at('19:00', 0)])).toBe('none');
  });

  it('does not judge a day that is still filling up, unless it is busy already', () => {
    expect(level([at('19:00', 4)], 3)).toBe('filling');
    expect(level([at('19:00', 9)], 3)).toBe('filling');
    expect(level([at('19:00', 10)], 3)).toBe('busy');
  });
});

describe('dayBuckets: meetups that are over', () => {
  const day = '2026-10-22'; // 목
  const w = { weekdayStart: '18:00', weekendStart: '14:00' };
  const at = (id: string, startsAt: string, source: 'somoim' | 'daangn' = 'somoim'): WeekMeetup => ({
    id, source, gymId: 'a', title: '정모', groupName: id, startsAt, participants: 5, capacity: null, url: `https://x/${id}`,
  });
  const lunch = at('lunch', '2026-10-22T04:00:00Z'); // 13:00
  const early = at('early', '2026-10-22T09:00:00Z'); // 18:00
  const late = at('late', '2026-10-22T11:00:00Z'); // 20:00
  const untimed = at('untimed', '2026-10-21T15:00:00Z');
  const bucket = (now?: string) => dayBuckets([lunch, early, late, untimed], 'a', [day], w, now ? Date.parse(now) : undefined)[0];
  const ids = (b: ReturnType<typeof bucket>) => ({ inWindow: b.inWindow.map((x) => x.id), outOfWindow: b.outOfWindow.map((x) => x.id), over: b.over.map((x) => x.id), untimed: b.untimed.map((x) => x.id), total: b.total });

  it('stops counting a meetup two hours after it started', () => {
    expect(ids(bucket('2026-10-22T10:59:00Z'))).toEqual({ inWindow: ['early', 'late'], outOfWindow: [], over: ['lunch'], untimed: ['untimed'], total: 10 });
    expect(ids(bucket('2026-10-22T11:00:00Z'))).toEqual({ inWindow: ['late'], outOfWindow: [], over: ['lunch', 'early'], untimed: ['untimed'], total: 5 });
  });

  it('counts everything when no time is given', () => {
    expect(ids(bucket())).toEqual({ inWindow: ['early', 'late'], outOfWindow: ['lunch'], over: [], untimed: ['untimed'], total: 10 });
  });
});
