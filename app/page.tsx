'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DayDetail } from '@/components/DayDetail';
import { DayTabs, weekdayName } from '@/components/DayTabs';
import type { GymPoint } from '@/components/GymMap';
import { SettingsPanel } from '@/components/SettingsPanel';
import { ShareButton } from '@/components/ShareButton';
import { WeekBars } from '@/components/WeekBars';
import { crowdLevel, dayBuckets, headcount, inWindow, isRental, isStillFilling, LEVEL_NAMES, type DayBucket } from '@/lib/crowd';
import { GYMS } from '@/lib/gyms/seed';
import { gymPath, readGymLink } from '@/lib/link';
import { kstDateKey, kstMinutesOfDay } from '@/lib/time';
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
  const min = kstMinutesOfDay(d);
  return `마지막 수집: ${mo}/${day} ${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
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
    setSelectedGym(id);
  }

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
          early: headcount(b?.outOfWindow ?? []), rental: b ? hasRental(b) : false, favorite: settings.favorites.includes(id),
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
    <main className="mx-auto flex h-dvh max-w-md flex-col gap-3 px-4 pb-4 pt-4">
      <header>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">암장 혼잡도</h1>
          <button type="button" onClick={() => open('settings')} className={`${pill} text-sm`}>
            설정
          </button>
        </div>
        <p className="text-xs opacity-60">소모임·당근 크루 정모 예보예요. 개인 이용객은 빠져 있어요.</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="opacity-60">{`평일 ${settings.weekdayStart} · 주말·공휴일 ${settings.weekendStart} 이후`}</span>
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

      <div className="relative min-h-0 flex-1">
        <GymMap points={points} selectedId={selectedGym} onSelect={selectGym} />

        <div className="pointer-events-none absolute left-2 right-2 top-2 z-[1000] flex flex-col items-start gap-1 text-[11px] text-[#171717]">
          <p className="flex gap-2 rounded-full bg-white/90 px-2.5 py-1 shadow">
            <span>
              <span className="mr-1 inline-block size-2.5 rounded-full bg-busy" />
              붐빔 {settings.busyThreshold}명+
            </span>
            <span>
              <span className="mr-1 inline-block size-2.5 rounded-full bg-normal" />
              보통 {Math.ceil(settings.busyThreshold / 2)}명+
            </span>
            <span>
              <span className="mr-1 inline-block size-2.5 rounded-full bg-quiet" />
              여유
            </span>
            <span>
              <span className="mr-1 inline-block size-2.5 rounded-full border-2 border-[#171717]" />
              즐겨찾기
            </span>
          </p>
          {week && date && isStillFilling(week.days.indexOf(date)) && (
            <p className="rounded-full bg-white/90 px-2.5 py-1 shadow">아직 신청이 모이는 중이라 실제보다 적게 보일 수 있어요</p>
          )}
          {(someOver || allOver) && <p className="rounded-full bg-white/90 px-2.5 py-1 shadow">{allOver ? '오늘 정모는 모두 끝났어요' : '끝난 정모는 빼고 보여줘요'}</p>}
        </div>

        {selectedPoint && (
          <section className="absolute inset-x-2 bottom-2 z-[1000] max-h-[60%] overflow-y-auto rounded-2xl border border-black/10 bg-[var(--background)] p-4 shadow-lg dark:border-white/15">
            <header className="-mb-1 -mr-3 -mt-2 flex items-center justify-between">
              <h2 className="min-w-0 font-semibold">{selectedPoint.name}</h2>
              <div className="flex shrink-0">
                <button
                  type="button"
                  onClick={() => toggleFavorite(selectedPoint.id)}
                  aria-pressed={selectedPoint.favorite}
                  aria-label={`${selectedPoint.name} 즐겨찾기`}
                  className={`${iconButton} text-xl`}
                >
                  {selectedPoint.favorite ? '★' : '☆'}
                </button>
                <button type="button" onClick={closeGym} aria-label="닫기" className={`${iconButton} opacity-60 hover:opacity-100`}>
                  ✕
                </button>
              </div>
            </header>
            <p className={`text-sm tabular-nums ${selectedPoint.level === 'busy' ? 'font-bold text-accent' : 'opacity-70'}`}>
              {selectedPoint.level !== 'none' && `${LEVEL_NAMES[selectedPoint.level]} · `}
              {totalLabel(selectedPoint.total, selectedBucket)}
            </p>
            {usual != null && date && <p className="text-xs opacity-70">{usualLabel(date, usual, selectedPoint.total)}</p>}
            {selectedBucket && hasRental(selectedBucket) && (
              <p className="mt-1 text-xs font-medium">대관 일정이 있어요. 이용할 수 있는지 암장에 확인해 보세요.</p>
            )}
            {date && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                <ShareButton
                  title={`${selectedPoint.name} ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${weekdayName(date)})`}
                  path={gymPath(selectedPoint.id, date)}
                  className={pill}
                />
                <a href={gymById.get(selectedPoint.id)!.naverUrl} target="_blank" rel="noreferrer" className={pill}>
                  네이버지도
                </a>
              </div>
            )}
            <div className="mt-2">
              <WeekBars
                buckets={buckets.get(selectedPoint.id)!}
                usual={usualWeek(selectedPoint.id)}
                busyThreshold={settings.busyThreshold}
                selected={date}
                onSelect={setDay}
              />
            </div>
            {selectedBucket && <DayDetail bucket={selectedBucket} />}
          </section>
        )}
      </div>
    </main>
  );
}
