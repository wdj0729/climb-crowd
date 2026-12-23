// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DayDetail } from '@/components/DayDetail';
import type { DayBucket } from '@/lib/crowd';
import type { WeekMeetup } from '@/lib/types';

const m = (over: Partial<WeekMeetup>): WeekMeetup => ({
  id: 'x', source: 'somoim', gymId: 'g', title: '정모', groupName: '크루명', startsAt: '2026-10-28T10:00:00.000Z',
  participants: 10, capacity: 14, url: 'https://www.somoim.co.kr/x', ...over,
});

describe('DayDetail', () => {
  it('lists in-window meetups with time, crew, headcount and source', () => {
    const bucket: DayBucket = {
      date: '2026-10-28', total: 22,
      inWindow: [m({ id: 'a' }), m({ id: 'b', startsAt: '2026-10-28T11:30:00.000Z', groupName: '당근크루', participants: 12, capacity: null, source: 'daangn', url: 'https://www.daangn.com/b' })],
      outOfWindow: [m({ id: 'c', startsAt: '2026-10-28T05:00:00.000Z', groupName: '낮크루', participants: 6, capacity: 8 })],
      untimed: [m({ id: 'd', startsAt: '2026-10-27T15:00:00.000Z', groupName: '미정크루', participants: 3, capacity: null })],
      over: [m({ id: 'e', startsAt: '2026-10-28T03:00:00.000Z', groupName: '아침크루', participants: 5, capacity: null })],
    };
    render(<DayDetail label="오늘" bucket={bucket} />);
    expect(screen.getByText('19:00 · 크루명 · 10/14명 · 소모임')).toBeInTheDocument();
    expect(screen.getByText('20:30 · 당근크루 · 12명 · 당근')).toBeInTheDocument();
    expect(screen.getByText('시간 미정 · 미정크루 · 3명 · 소모임').closest('[data-dim]')?.getAttribute('data-dim')).toBe('false');
    const dim = screen.getByText('14:00 · 낮크루 · 6/8명 · 소모임').closest('[data-dim]');
    expect(dim?.getAttribute('data-dim')).toBe('true');
    expect(screen.getByText('끝남 · 12:00 · 아침크루 · 5명 · 소모임').closest('[data-dim]')?.getAttribute('data-dim')).toBe('true');
    expect(screen.getByRole('heading', { name: /^오늘 정모 5개/ })).toBeInTheDocument();
    const link = screen.getByText('19:00 · 크루명 · 10/14명 · 소모임').closest('a')!;
    expect(link.getAttribute('href')).toBe('https://www.somoim.co.kr/x');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  const dayOf = (...inWindow: WeekMeetup[]): DayBucket => ({ date: '2026-10-28', total: 0, inWindow, outOfWindow: [], untimed: [], over: [] });

  it('says when crews are there together', () => {
    render(<DayDetail label="오늘" bucket={dayOf(m({ id: 'a' }), m({ id: 'b', startsAt: '2026-10-28T11:30:00.000Z', participants: 12, url: 'https://x/b' }))} />);
    expect(screen.getByText('20:30~21:00에 2팀이 겹쳐요 · 22명')).toBeInTheDocument();
    expect(screen.getByText(/2시간씩 머문다고/)).toBeInTheDocument();
  });

  it('says when crews come at different times', () => {
    render(<DayDetail label="오늘" bucket={dayOf(m({ id: 'a', startsAt: '2026-10-28T05:00:00.000Z' }), m({ id: 'b', participants: 50, url: 'https://x/b' }))} />);
    expect(screen.getByText('팀끼리 겹치지 않아요 · 가장 많을 때 50명')).toBeInTheDocument();
  });

  it('puts the overlap in the heading, above the meetups', () => {
    render(<DayDetail label="월요일" bucket={dayOf(m({ id: 'a' }), m({ id: 'b', url: 'https://x/b' }))} />);
    expect(screen.getByRole('heading', { name: '월요일 정모 2개 · 19:00~21:00에 2팀이 겹쳐요 · 20명' })).toBeInTheDocument();
  });

  it('says nothing about overlap for a single crew', () => {
    render(<DayDetail label="오늘" bucket={dayOf(m({ id: 'a' }))} />);
    expect(screen.queryByText(/겹/)).toBeNull();
  });

  it('shows nothing when there are no meetups that day', () => {
    const { container } = render(<DayDetail label="오늘" bucket={{ date: '2026-10-28', total: 0, inWindow: [], outOfWindow: [], untimed: [], over: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
