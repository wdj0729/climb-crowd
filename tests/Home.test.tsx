// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UsualPattern } from '@/lib/types';

vi.mock('@/components/GymMap', () => ({
  default: (props: { points: { id: string; name: string; total: number }[]; onSelect(id: string): void }) => (
    <div data-testid="map">
      {props.points.map((p) => (
        <button key={p.id} type="button" aria-label={`핀 ${p.name} ${p.total}명`} onClick={() => props.onSelect(p.id)} />
      ))}
    </div>
  ),
}));

const meetup = (id: string, gymId: string, startsAt: string, participants: number) => ({
  id, source: 'somoim', gymId, title: '정모', groupName: `크루${id}`, startsAt, participants, capacity: null, url: `https://www.somoim.co.kr/${id}`,
});

let week: { days: string[]; lastScrapeAt: null; meetups: ReturnType<typeof meetup>[]; usual?: UsualPattern } = { days: ['2026-10-23'], lastScrapeAt: null, meetups: [] };

async function renderHome(favorites: string[] = []) {
  localStorage.clear();
  if (favorites.length) localStorage.setItem('climb-crowd:v1', JSON.stringify({ favorites }));
  vi.resetModules(); // the settings store caches per module
  const { default: Home } = await import('@/app/page');
  render(<Home />);
}

beforeEach(() => {
  week = { days: ['2026-10-23'], lastScrapeAt: null, meetups: [] };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(week))));
  history.replaceState(null, '', '/');
});

describe('Home', () => {
  it('opens on the map', async () => {
    await renderHome();
    expect(await screen.findByTestId('map')).toBeInTheDocument();
    expect(screen.getByText(/개인 이용객은 빠져 있어요/)).toBeInTheDocument();
    expect(screen.getByText('평일 18:00 · 주말·공휴일 14:00 이후')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '뒤로' })).toBeNull();
  });

  it('returns to the map from the settings with 뒤로', async () => {
    await renderHome();
    fireEvent.click(screen.getByRole('button', { name: '설정' }));
    expect(screen.queryByTestId('map')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '뒤로' }));
    expect(await screen.findByTestId('map')).toBeInTheDocument();
  });

  it("closes the settings on the phone's back gesture", async () => {
    await renderHome();
    fireEvent.click(screen.getByRole('button', { name: '설정' }));
    expect(screen.getByLabelText('평일 이 시간 이후')).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    });
    await waitFor(() => expect(screen.queryByLabelText('평일 이 시간 이후')).toBeNull());
  });

  it('says when the week could not be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    await renderHome();
    expect(await screen.findByText(/데이터를 불러오지 못했어요/)).toBeInTheDocument();
  });
});

describe('Home map', () => {
  beforeEach(() => {
    week = {
      days: ['2026-10-23', '2026-10-24'],
      lastScrapeAt: null,
      meetups: [
        meetup('a', 'peakers-jongno', '2026-10-23T11:00:00.000Z', 12), // 금 20:00
        meetup('b', 'theclimb-gangnam', '2026-10-24T08:00:00.000Z', 25), // 토 17:00
      ],
    };
  });

  it("pins favourites and gyms with a crowd today", async () => {
    await renderHome(['peakers-jongno']);
    expect(await screen.findByLabelText('핀 피커스 종로점 12명')).toBeInTheDocument();
    expect(screen.queryByLabelText(/핀 더클라임 강남점/)).toBeNull(); // not a favourite, nobody there today
    expect(screen.getByRole('tab', { name: /오늘/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('recounts every pin when another day is picked', async () => {
    await renderHome(['peakers-jongno']);
    await screen.findByLabelText('핀 피커스 종로점 12명');
    fireEvent.click(screen.getByRole('tab', { name: /토/ }));
    expect(screen.getByLabelText('핀 피커스 종로점 0명')).toBeInTheDocument();
    expect(screen.getByLabelText('핀 더클라임 강남점 25명')).toBeInTheDocument();
  });

  it('keeps the gym being looked at when the day changes', async () => {
    await renderHome();
    fireEvent.click(await screen.findByRole('tab', { name: /토/ }));
    fireEvent.click(screen.getByLabelText('핀 더클라임 강남점 25명'));
    fireEvent.click(screen.getByRole('tab', { name: /오늘/ }));
    expect(screen.getByRole('heading', { name: '더클라임 강남점' })).toBeInTheDocument();
    expect(screen.getByText('등록된 정모 없음')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^24일 토요일, 25명/ })); // the bar in its week
    expect(screen.getByRole('tab', { name: /토/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('leaves out gyms whose meetups are all before the window', async () => {
    week.meetups.push(meetup('c', 'theclimb-gangnam', '2026-10-23T04:00:00.000Z', 6)); // 금 13:00
    await renderHome();
    expect(await screen.findByLabelText('핀 피커스 종로점 12명')).toBeInTheDocument();
    expect(screen.queryByLabelText(/핀 더클라임 강남점/)).toBeNull();
  });

  it('still tells about early meetups at a starred gym', async () => {
    week.meetups = [meetup('a', 'peakers-jongno', '2026-10-23T04:00:00.000Z', 6)]; // 금 13:00
    await renderHome(['peakers-jongno']);
    fireEvent.click(await screen.findByLabelText('핀 피커스 종로점 0명'));
    expect(screen.getByText('이른 시간에만 6명')).toBeInTheDocument();
  });

  it('warns that a rented gym may be closed', async () => {
    week.meetups = [{ ...meetup('a', 'peakers-jongno', '2026-10-23T11:00:00.000Z', 50), title: '연말 대관 행사' }];
    await renderHome();
    fireEvent.click(await screen.findByLabelText('핀 피커스 종로점 50명'));
    expect(screen.getByText(/대관 일정이 있어요/)).toBeInTheDocument();
  });

  it('says later days are still filling up', async () => {
    week.days = ['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26'];
    await renderHome();
    await screen.findByRole('tab', { name: /월/ });
    expect(screen.queryByText(/신청이 모이는 중/)).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /월/ }));
    expect(screen.getByText(/신청이 모이는 중/)).toBeInTheDocument();
  });

  it("shows a tapped gym's meetups for the chosen day and can star it", async () => {
    await renderHome(['peakers-jongno']);
    fireEvent.click(await screen.findByRole('tab', { name: /토/ }));
    fireEvent.click(await screen.findByLabelText('핀 더클라임 강남점 25명'));
    expect(screen.getByRole('heading', { name: '더클라임 강남점' })).toBeInTheDocument();
    expect(screen.getByText('붐빔 · 25명')).toBeInTheDocument();
    expect(screen.getByText('17:00 · 크루b · 25명 · 소모임')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '더클라임 강남점 즐겨찾기' }));
    expect(screen.getByRole('button', { name: '더클라임 강남점 즐겨찾기' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Home forecast wording', () => {
  it('compares the day with a usual one', async () => {
    week = {
      days: ['2026-10-23'], lastScrapeAt: null, meetups: [meetup('a', 'peakers-jongno', '2026-10-23T11:00:00.000Z', 12)],
      usual: { days: [4, 4, 4, 4, 4, 4, 4], slots: { 'peakers-jongno': [[5, 19 * 60, 20]] } },
    };
    await renderHome();
    fireEvent.click(await screen.findByLabelText('핀 피커스 종로점 12명'));
    expect(screen.getByText('평소 금요일 정모 평균 5명 · 평소보다 많아요')).toBeInTheDocument();
  });

  it('shows a gym whose only meetup has no set time', async () => {
    week.meetups = [meetup('a', 'peakers-jongno', '2026-10-22T15:00:00.000Z', 5)]; // 금 00:00
    await renderHome();
    fireEvent.click(await screen.findByLabelText('핀 피커스 종로점 0명'));
    expect(screen.getByText('시간 미정 5명')).toBeInTheDocument();
    expect(screen.getByText('시간 미정 · 크루a · 5명 · 소모임')).toBeInTheDocument();
  });

  it('does not call a gym without meetups empty', async () => {
    await renderHome(['peakers-jongno']);
    fireEvent.click(await screen.findByLabelText('핀 피커스 종로점 0명'));
    expect(screen.getByText('등록된 정모 없음')).toBeInTheDocument();
  });
});

describe('Home refresh', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reloads the week when the app is reopened later, and drops a day that has passed', async () => {
    week = { days: ['2026-10-23', '2026-10-24'], lastScrapeAt: null, meetups: [] };
    await renderHome();
    fireEvent.click(await screen.findByRole('tab', { name: /오늘/ }));
    expect(screen.getByRole('tab', { name: /오늘/ })).toHaveTextContent('23');

    fireEvent(document, new Event('visibilitychange'));
    expect(fetch).toHaveBeenCalledTimes(1); // just loaded

    week = { days: ['2026-10-24', '2026-10-25'], lastScrapeAt: null, meetups: [] };
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000);
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(screen.getByRole('tab', { name: /오늘/ })).toHaveTextContent('24'));
    expect(screen.getByRole('tab', { name: /오늘/ })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Home sharing', () => {
  beforeEach(() => {
    week = {
      days: ['2026-10-23', '2026-10-24'], lastScrapeAt: null,
      meetups: [meetup('b', 'theclimb-gangnam', '2026-10-24T08:00:00.000Z', 25)], // 토 17:00
    };
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'clipboard');
  });
  const define = (key: 'share' | 'clipboard', value: unknown) => Object.defineProperty(navigator, key, { configurable: true, value });

  it('opens a shared gym and day on the map', async () => {
    history.replaceState(null, '', '/?gym=theclimb-gangnam&day=2026-10-24');
    await renderHome();
    expect(await screen.findByRole('heading', { name: '더클라임 강남점' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /토/ })).toHaveAttribute('aria-selected', 'true');
    expect(location.search).toBe(''); // reopening the app later must not jump back to this gym
  });

  it('shows today for a link whose day has passed, even when no crew meets there any more', async () => {
    history.replaceState(null, '', '/?gym=theclimb-mullae&day=2026-10-01');
    await renderHome();
    expect(await screen.findByRole('heading', { name: '더클라임 문래점' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /오늘/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('등록된 정모 없음')).toBeInTheDocument();
  });

  async function openShared() {
    history.replaceState(null, '', '/?gym=theclimb-gangnam&day=2026-10-24');
    await renderHome();
    return screen.findByRole('button', { name: '공유' });
  }
  const url = 'http://localhost:3000/?gym=theclimb-gangnam&day=2026-10-24';

  it("hands the link to the phone's share sheet", async () => {
    const share = vi.fn(async () => {});
    define('share', share);
    fireEvent.click(await openShared());
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: '더클라임 강남점 10월 24일 (토)', url }));
  });

  it('copies the link where there is no share sheet', async () => {
    const writeText = vi.fn(async () => {});
    define('clipboard', { writeText });
    fireEvent.click(await openShared());
    expect(await screen.findByText('링크를 복사했어요')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it('does not copy when the share sheet is just closed', async () => {
    const writeText = vi.fn(async () => {});
    define('clipboard', { writeText });
    const share = vi.fn(async () => { throw new DOMException('closed', 'AbortError'); });
    define('share', share);
    fireEvent.click(await openShared());
    await waitFor(() => expect(share).toHaveBeenCalled());
    await act(async () => {});
    expect(writeText).not.toHaveBeenCalled();
  });

  it('says so when the link could not be copied', async () => {
    fireEvent.click(await openShared()); // no clipboard at all
    expect(await screen.findByText('링크를 복사하지 못했어요')).toBeInTheDocument();
  });

  it('links to Naver map', async () => {
    await openShared();
    const link = screen.getByRole('link', { name: '네이버지도' });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/map\.naver\.com\//);
    expect(link).toHaveAttribute('target', '_blank');
  });
});
