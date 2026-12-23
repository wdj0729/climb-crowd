// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FavoritesWeek } from '@/components/FavoritesWeek';
import { dayBuckets } from '@/lib/crowd';
import type { WeekMeetup } from '@/lib/types';

const days = ['2026-10-23', '2026-10-24'];
const meetup = (id: string, startsAt: string, participants: number): WeekMeetup => ({
  id, source: 'somoim', gymId: 'a', title: '정모', groupName: id, startsAt, participants, capacity: null, url: `https://x/${id}`,
});

function show(meetups: WeekMeetup[]) {
  const buckets = dayBuckets(meetups, 'a', days, { weekdayStart: '18:00', weekendStart: '14:00' });
  render(<FavoritesWeek gyms={[{ id: 'a', name: '암장', buckets, usual: [null, null] }]} busyThreshold={10} onSelect={() => {}} />);
}

describe('FavoritesWeek', () => {
  it('says when crews overlap into a crowd', () => {
    show([
      meetup('a', '2026-10-23T09:30:00.000Z', 9), meetup('b', '2026-10-23T10:00:00.000Z', 3), // 금 18:30, 19:00
      meetup('c', '2026-10-24T06:00:00.000Z', 6), meetup('d', '2026-10-24T06:00:00.000Z', 6), // 토 15:00
    ]);
    expect(screen.getByText('오늘 19:00~20:30 2팀 겹침 · 12명')).toBeInTheDocument();
    expect(screen.getByText('토 15:00~17:00 2팀 겹침 · 12명')).toBeInTheDocument();
  });

  it('says how crowded each day is in words', () => {
    show([meetup('a', '2026-10-23T10:00:00.000Z', 3), meetup('b', '2026-10-24T06:00:00.000Z', 12)]);
    expect(screen.getByRole('button', { name: /^23일 금요일, 3명 여유/ })).toHaveTextContent('여유');
    expect(screen.getByRole('button', { name: /^24일 토요일, 12명 붐빔/ })).toHaveTextContent('붐빔');
  });

  it('does not call a day without meetups quiet', () => {
    show([]);
    expect(screen.getByRole('button', { name: /^23일 금요일/ })).not.toHaveTextContent('여유');
  });

  it('stays quiet about small overlaps and a single big crew', () => {
    show([
      meetup('a', '2026-10-23T10:00:00.000Z', 2), meetup('b', '2026-10-23T10:00:00.000Z', 3),
      meetup('c', '2026-10-24T06:00:00.000Z', 20),
    ]);
    expect(screen.queryByText(/겹침/)).toBeNull();
  });
});
