'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DayDetail } from '@/components/DayDetail';
import { DayTabs, weekdayName } from '@/components/DayTabs';
import { GymList, type GymRow } from '@/components/GymList';
import type { GymPoint } from '@/components/GymMap';
import { SettingsPanel } from '@/components/SettingsPanel';
import { ShareButton } from '@/components/ShareButton';
import { WeekBars } from '@/components/WeekBars';
import { crewCount, crowdLevel, dayBuckets, headcount, inWindow, isRental, isStillFilling, LEVEL_NAMES, type DayBucket } from '@/lib/crowd';
import { GYMS } from '@/lib/gyms/seed';
import { gymPath, readGymLink } from '@/lib/link';
import { kstDateKey, kstTime } from '@/lib/time';
import type { WeekResponse } from '@/lib/types';
import { isAboveUsual, usualCrowd } from '@/lib/usual';
import { useSettings } from '@/lib/useSettings';

// Leaflet needs `window`, so the map only ever renders in the browser.
const GymMap = dynamic(() => import('@/components/GymMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />,
});

/** Coming back to the app after this long reloads the week, so yesterday isn't still called 오늘. */
const REFRESH_MS = 10 * 60 * 1000;

/** How often to check for meetups that are over; anything shorter would redraw the map for nothing. */
const CLOCK_MS = 10 * 60 * 1000;
const clock = () => Math.floor(Date.now() / CLOCK_MS) * CLOCK_MS;

const gymById = new Map(GYMS.map((g) => [g.id, g]));

/** Never a bare "0명" for a day without crews: that would read as an empty gym. */
function totalLabel(total: number, bucket: DayBucket | undefined): string {
  const untimed = bucket?.untimed.length ? `시간 미정 ${headcount(bucket.untimed)}명` : '';
  if (total > 0 || bucket?.inWindow.length) return untimed ? `${total}명 + ${untimed}` : `${total}명`;
  if (untimed) return untimed;
  if (!bucket?.outOfWindow.length) return bucket?.over.length ? '오늘 정모 끝남' : '등록된 정모 없음';
  const early = headcount(bucket.outOfWindow);
  return early > 0 ? `이른 시간에만 ${early}명` : '이 시간대 정모 없음';
}

function hasRental(b: DayBucket): boolean {
  return [...b.inWindow, ...b.untimed, ...b.outOfWindow, ...b.over].some(isRental);
}

function usualLabel(date: string, usual: number, total: number): string {
  const day = `평소 ${weekdayName(date)}요일`;
  if (Math.round(usual) === 0) return `${day}에는 정모가 거의 없어요`;
  return `${day} 정모 평균 ${Math.round(usual)}명${isAboveUsual(total, usual) ? ' · 평소보다 많아요' : ''}`;
}

function scrapedLabel(iso: string | null): string {
  if (!iso) return '아직 수집 전';
  const d = new Date(iso);
  const [, mo, day] = kstDateKey(d).split('-').map(Number);
  return `마지막 수집: ${mo}/${day} ${kstTime(d)}`;
}

/** A gym's line in the list: when its crews come, or why there is no headcount. */
function rowDetail(p: GymPoint, bucket: DayBucket | undefined, usual: number | null): string {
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

type View = 'map' | 'settings';

/** What our history entries hold, next to Next.js's own fields. */
interface HistoryState {
  view?: View;
  /** The gym whose panel is open. */
  gym?: string;
}

const historyState = () => history.state as HistoryState | null;

// Next.js reloads the page on going back when its own fields are missing, so they are carried along.
const nextState = (change: HistoryState) => ({ ...history.state, ...change });

// The invisible ::after makes the small pill as tall as a fingertip.
const pill = "relative rounded-full border border-black/15 px-3 py-1 after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] dark:border-white/20";
const iconButton = 'flex size-11 items-center justify-center';

function LegendItem(props: { dot: string; children: React.ReactNode }) {
  return (
    <span>
      <span className={`mr-1 inline-block size-2.5 rounded-full ${props.dot}`} />
      {props.children}
    </span>
  );
}

function SubScreen(props: { title: string; onBack(): void; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-4 pb-16 pt-4">
      <header className="sticky top-0 z-10 -mx-4 mb-3 flex items-center gap-2 bg-[var(--background)] px-4 py-2">
        <button type="button" onClick={props.onBack} className={`${pill} text-sm`} aria-label="뒤로">
          ← 뒤로
        </button>
        <h1 className="text-lg font-bold">{props.title}</h1>
      </header>
      {props.children}
    </main>
  );
}

export default function Home() {
  const [settings, update] = useSettings();
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [error, setError] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [selectedGym, setSelectedGym] = useState<string | null>(null);
  const [view, setView] = useState<View>('map');

  const [now, setNow] = useState<number>();

  const loadedAt = useRef(0);

  const load = useCallback(() => {
    loadedAt.current = Date.now();
    fetch('/api/week')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((w: WeekResponse) => {
        setNow(clock());
        setWeek(w);
        setError(false);
      })
      .catch(() => {
        loadedAt.current = 0; // try again the next time the app is opened
        setError(true);
      });
  }, []);

  useEffect(() => {
    load();
    const ticking = setInterval(() => setNow(clock()), 60 * 1000);
    // An installed app is resumed rather than reloaded, sometimes days later.
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(clock());
      if (Date.now() - loadedAt.current > REFRESH_MS) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    // The phone's back gesture/button pops our history entry; show whatever screen it belongs to.
    const onPop = (e: PopStateEvent) => {
      const state = e.state as HistoryState | null;
      setView(state?.view ?? 'map');
      setSelectedGym(state?.gym ?? null);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      clearInterval(ticking);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('popstate', onPop);
    };
  }, [load]);

  useEffect(() => {
    const link = readGymLink(location.search);
    if (!link) return;
    // Drop the link so that reopening the app later doesn't jump back to this gym.
    // Next.js keeps its own fields in the state and reloads the page if they are missing.
    history.replaceState(history.state, '', location.pathname);
    // The address can only be read after hydration: the page is prerendered without it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedGym(link.gymId);
    setDay(link.day);
  }, []);

  function open(next: View) {
    history.pushState(nextState({ view: next, gym: selectedGym ?? undefined }), '');
    setView(next);
  }

  /** The first gym gets a history entry of its own, so that going back closes its panel. */
  function selectGym(id: string) {
    if (historyState()?.gym) history.replaceState(nextState({ gym: id }), '');
    else history.pushState(nextState({ gym: id }), '');
    if (!selectedGym) listScroll.current = window.scrollY;
    setSelectedGym(id);
  }

  // The list and a gym's details take turns in the same place, so each needs its own scroll position.
  const listScroll = useRef(0);
  const shownGym = useRef<string | null>(null);
  useLayoutEffect(() => {
    const switched = (shownGym.current === null) !== (selectedGym === null);
    shownGym.current = selectedGym;
    if (switched) window.scrollTo(0, selectedGym ? 0 : listScroll.current);
  }, [selectedGym]);

  function closeGym() {
    if (historyState()?.gym) history.back();
    else setSelectedGym(null); // opened from a shared link
  }

  function back() {
    if (historyState()?.view) history.back();
    else setView('map');
  }

  function toggleFavorite(id: string) {
    const favorites = settings.favorites.includes(id) ? settings.favorites.filter((f) => f !== id) : [...settings.favorites, id];
    update({ ...settings, favorites });
  }

  // A picked day can drop out of the week when the data is reloaded on a later date.
  const date = (day && week?.days.includes(day) ? day : week?.days[0]) ?? null;

  // Favourites always show on the map; other gyms appear on days a crew meets there in the time window.
  const buckets = useMemo(() => {
    if (!week) return new Map<string, DayBucket[]>();
    // The gym being looked at may have come from a shared link, with no meetups this week.
    const ids = new Set([...settings.favorites, ...week.meetups.map((m) => m.gymId), ...(selectedGym ? [selectedGym] : [])]);
    return new Map([...ids].filter((id) => gymById.has(id)).map((id) => [id, dayBuckets(week.meetups, id, week.days, settings, now)]));
  }, [week, settings, selectedGym, now]);

  const points = useMemo<GymPoint[]>(
    () =>
      [...buckets].map(([id, bs]) => {
        const g = gymById.get(id)!;
        const i = bs.findIndex((x) => x.date === date);
        const b = bs[i] as DayBucket | undefined;
        return {
          id, name: g.name, lat: g.lat, lon: g.lon, total: b?.total ?? 0,
          level: b ? crowdLevel(b, settings.busyThreshold, i) : 'none', untimed: headcount(b?.untimed ?? []),
          early: headcount(b?.outOfWindow ?? []), rental: b ? hasRental(b) : false, favorite: settings.favorites.includes(id), inSeoul: g.inSeoul,
        };
        // The gym being looked at stays, so it can be followed from day to day.
      }).filter((p) => p.favorite || p.total > 0 || p.untimed > 0 || p.id === selectedGym),
    [buckets, date, settings.favorites, settings.busyThreshold, selectedGym],
  );

  const selectedPoint = points.find((p) => p.id === selectedGym) ?? null;
  const selectedBucket = selectedGym ? buckets.get(selectedGym)?.find((b) => b.date === date) : undefined;

  const today = date && date === week?.days[0] ? [...buckets.values()].map((bs) => bs[0]) : [];
  // Meetups before the time window were never counted, so nothing changes when they end.
  const someOver = today.some((b) => b.over.some((m) => inWindow(new Date(m.startsAt), settings)));
  const allOver = today.some((b) => b.over.length > 0) && today.every((b) => !b.inWindow.length && !b.outOfWindow.length && !b.untimed.length);

  const usual = selectedGym && date ? usualCrowd(week?.usual, selectedGym, date, settings) : null;
  const dayName = date === week?.days[0] ? '오늘' : date ? `${weekdayName(date)}요일` : '';
  const filling = !!week && !!date && isStillFilling(week.days.indexOf(date));

  const rows = points
    .map((p): GymRow => ({
      ...p,
      detail: rowDetail(p, buckets.get(p.id)?.find((b) => b.date === date), date ? usualCrowd(week?.usual, p.id, date, settings) : null),
    }))
    .sort((a, b) => b.total - a.total || b.untimed - a.untimed || a.name.localeCompare(b.name, 'ko'));
  const withMeetups = rows.filter((r) => r.total > 0 || r.untimed > 0).length;
  const listTitle = withMeetups
    ? `${dayName} 정모 있는 암장 ${withMeetups}곳`
    : allOver ? '오늘은 남은 정모가 없어요' : '이 시간대에 정모 있는 암장이 없어요';

  const usualWeek = (gymId: string) => (week?.days ?? []).map((d) => usualCrowd(week?.usual, gymId, d, settings));

  if (view === 'settings') {
    return (
      <SubScreen title="설정" onBack={back}>
        <section className="rounded-2xl border border-black/10 p-4 dark:border-white/15">
          <SettingsPanel settings={settings} onChange={update} />
        </section>
      </SubScreen>
    );
  }

  return (
    <main className="mx-auto flex max-w-md flex-col gap-3 px-4 pb-10 pt-4">
      <header>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">암장 혼잡도</h1>
          <button type="button" onClick={() => open('settings')} className={`${pill} text-sm`}>
            설정
          </button>
        </div>
        <p className="text-xs opacity-60">소모임·당근 크루 정모 예보예요.</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="opacity-60">{`평일 ${settings.weekdayStart}, 주말·공휴일 ${settings.weekendStart} 이후 정모만 세요`}</span>
          <span className={error ? 'text-accent' : 'opacity-60'}>
            {error ? '데이터를 불러오지 못했어요.' : week ? scrapedLabel(week.lastScrapeAt) : '불러오는 중…'}
          </span>
          {error && (
            <button
              type="button"
              onClick={() => {
                setError(false);
                load();
              }}
              className={pill}
            >
              다시 시도
            </button>
          )}
        </p>
      </header>

      {week && date && <DayTabs days={week.days} selected={date} onSelect={setDay} />}

      {/* svh stays the same while the browser's address bar slides away, so the map doesn't jump. */}
      <div className="relative h-[36svh] min-h-48">
        <GymMap points={points} selectedId={selectedGym} onSelect={selectGym} />

        <div className="pointer-events-none absolute left-2 right-2 top-2 z-[1000] flex flex-col items-start gap-1 text-[11px] text-[#171717]">
          {/* Days still filling up have no 보통 or 여유 pins. */}
          {(!filling || points.some((p) => p.level === 'busy' || p.favorite)) && (
            <p className="flex gap-2 rounded-full bg-white/90 px-2.5 py-1 shadow">
              <LegendItem dot="bg-busy">붐빔 {settings.busyThreshold}명+</LegendItem>
              {!filling && <LegendItem dot="bg-normal">보통 {Math.ceil(settings.busyThreshold / 2)}명+</LegendItem>}
              {!filling && <LegendItem dot="bg-quiet">여유</LegendItem>}
              <LegendItem dot="border-2 border-[#171717]">즐겨찾기</LegendItem>
            </p>
          )}
          {filling && (
            <p className="rounded-full bg-white/90 px-2.5 py-1 shadow">
              <LegendItem dot="bg-filling">연한 색: 아직 모이는 중이라 더 늘 수 있어요</LegendItem>
            </p>
          )}
          {(someOver || allOver) && <p className="rounded-full bg-white/90 px-2.5 py-1 shadow">{allOver ? '오늘 정모는 모두 끝났어요' : '끝난 정모는 빼고 보여줘요'}</p>}
        </div>
      </div>

      {selectedPoint && date ? (
        <section>
          <header>
            <div className="-mr-2 flex items-center justify-between">
              <button type="button" onClick={closeGym} aria-label="목록" className={`${pill} text-[13px]`}>
                ‹ 목록
              </button>
              <button
                type="button"
                onClick={() => toggleFavorite(selectedPoint.id)}
                aria-pressed={selectedPoint.favorite}
                aria-label={`${selectedPoint.name} 즐겨찾기`}
                className={`${iconButton} text-xl`}
              >
                {selectedPoint.favorite ? '★' : '☆'}
              </button>
            </div>
            <h2 className="text-lg font-bold">{selectedPoint.name}</h2>
          </header>
          <p className={`text-sm font-semibold tabular-nums ${selectedPoint.level === 'busy' ? 'text-accent' : ''}`}>
            {selectedPoint.level !== 'none' && `${LEVEL_NAMES[selectedPoint.level]} · `}
            {totalLabel(selectedPoint.total, selectedBucket)}
          </p>
          {usual != null && <p className="text-xs opacity-70">{usualLabel(date, usual, selectedPoint.total)}</p>}
          {selectedBucket && hasRental(selectedBucket) && (
            <p className="mt-1 text-xs font-medium">대관 일정이 있어요. 이용할 수 있는지 암장에 확인해 보세요.</p>
          )}
          {selectedBucket && <DayDetail label={dayName} bucket={selectedBucket} />}
          <h3 className="mb-1 mt-4 text-[13px] font-bold">이번 주</h3>
          <WeekBars
            buckets={buckets.get(selectedPoint.id)!}
            usual={usualWeek(selectedPoint.id)}
            busyThreshold={settings.busyThreshold}
            selected={date}
            onSelect={setDay}
          />
          <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
            <ShareButton
              title={`${selectedPoint.name} ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${weekdayName(date)})`}
              path={gymPath(selectedPoint.id, date)}
              className={pill}
            />
            <a href={gymById.get(selectedPoint.id)!.naverUrl} target="_blank" rel="noreferrer" className={pill}>
              네이버지도
            </a>
          </div>
        </section>
      ) : (
        week && <GymList title={listTitle} rows={rows} onSelect={selectGym} />
      )}
    </main>
  );
}
