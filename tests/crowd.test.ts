import { describe, expect, it } from 'vitest';
import { dayBuckets, inWindow, isLesson, isRental } from '@/lib/crowd';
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
