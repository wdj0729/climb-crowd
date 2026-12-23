'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DayDetail } from '@/components/DayDetail';
import { DayTabs, weekdayName } from '@/components/DayTabs';
import { FavoritesWeek, type GymWeek } from '@/components/FavoritesWeek';
import { GymPicker } from '@/components/GymPicker';
import type { GymPoint } from '@/components/GymMap';
import { SettingsPanel } from '@/components/SettingsPanel';
import { ShareButton } from '@/components/ShareButton';
import { WeekBars } from '@/components/WeekBars';
import { crowdLevel, dayBuckets, headcount, isRental, isStillFilling, LEVEL_NAMES, type DayBucket } from '@/lib/crowd';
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

const gymById = new Map(GYMS.map((g) => [g.id, g]));

/** Never a bare "0명" for a day without crews: that would read as an empty gym. */
function totalLabel(total: number, bucket: DayBucket | undefined): string {
  const untimed = bucket?.untimed.length ? `시간 미정 ${headcount(bucket.untimed)}명` : '';
  if (total > 0 || bucket?.inWindow.length) return untimed ? `${total}명 + ${untimed}` : `${total}명`;
  if (untimed) return untimed;
  if (!bucket?.outOfWindow.length) return '등록된 정모 없음';
  const early = headcount(bucket.outOfWindow);
  return early > 0 ? `이른 시간에만 ${early}명` : '이 시간대 정모 없음';
}

function hasRental(b: DayBucket): boolean {
  return [...b.inWindow, ...b.untimed, ...b.outOfWindow].some(isRental);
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

type View = 'home' | 'map' | 'gyms' | 'settings';

const pill = 'rounded-full border border-black/15 px-3 py-1 dark:border-white/20';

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
  const [settings, update, hydrated] = useSettings();
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [error, setError] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [selectedGym, setSelectedGym] = useState<string | null>(null);
  const [view, setView] = useState<View>('home');

  const loadedAt = useRef(0);

  useEffect(() => {
    const load = () => {
      loadedAt.current = Date.now();
      fetch('/api/week')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((w: WeekResponse) => {
          setWeek(w);
          setError(false);
        })
        .catch(() => {
          loadedAt.current = 0; // try again the next time the app is opened
          setError(true);
        });
    };
    load();
    // An installed app is resumed rather than reloaded, sometimes days later.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > REFRESH_MS) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    // The phone's back gesture/button pops our history entry; show whatever screen it belongs to.
    const onPop = (e: PopStateEvent) => setView((e.state as { view?: View } | null)?.view ?? 'home');
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  useEffect(() => {
    const link = readGymLink(location.search);
    if (!link) return;
    // Put home behind the map, and drop the link so that reopening the app later starts at home.
    // Next.js keeps its own fields in the state and reloads the page if they are missing.
    history.replaceState(history.state, '', location.pathname);
    history.pushState({ ...history.state, view: 'map' satisfies View }, '');
    // The address can only be read after hydration: the page is prerendered without it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedGym(link.gymId);
    setDay(link.day);
    setView('map');
  }, []);

  function open(next: View) {
    history.pushState({ view: next }, '');
    setView(next);
  }

  function back() {
    if ((history.state as { view?: View } | null)?.view) history.back();
    else setView('home');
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
    return new Map([...ids].filter((id) => gymById.has(id)).map((id) => [id, dayBuckets(week.meetups, id, week.days, settings)]));
  }, [week, settings, selectedGym]);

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

  const usual = selectedGym && date ? usualCrowd(week?.usual, selectedGym, date, settings) : null;
  const usualWeek = (gymId: string) => (week?.days ?? []).map((d) => usualCrowd(week?.usual, gymId, d, settings));

  if (view === 'gyms') {
    return (
      <SubScreen title={settings.favorites.length ? `암장 선택 (${settings.favorites.length})` : '자주 가는 암장을 골라 주세요'} onBack={back}>
        <GymPicker favorites={settings.favorites} onToggle={toggleFavorite} />
      </SubScreen>
    );
  }

  if (view === 'settings') {
    return (
      <SubScreen title="설정" onBack={back}>
        <section className="rounded-2xl border border-black/10 p-4 dark:border-white/15">
          <SettingsPanel settings={settings} onChange={update} />
        </section>
      </SubScreen>
    );
  }

  const status = (
    <p className={`text-xs ${error ? 'text-[#e4572e]' : 'opacity-60'}`}>
      {error ? '데이터를 불러오지 못했어요. 잠시 후 다시 열어 주세요.' : week ? scrapedLabel(week.lastScrapeAt) : '불러오는 중…'}
    </p>
  );

  if (view === 'map') {
    return (
      <main className="mx-auto flex h-dvh max-w-md flex-col gap-3 px-4 pb-4 pt-4">
        <header>
          <div className="mb-1 flex items-center gap-2">
            <button type="button" onClick={back} className={`${pill} text-sm`} aria-label="뒤로">
              ← 뒤로
            </button>
            <h1 className="text-lg font-bold">지도</h1>
          </div>
          <p className="text-xs opacity-60">
            {`평일 ${settings.weekdayStart} · 주말·공휴일 ${settings.weekendStart} 이후 정모 인원`}
          </p>
          {(error || !week) && status}
        </header>

        {week && date && <DayTabs days={week.days} selected={date} onSelect={setDay} />}

        <div className="relative min-h-0 flex-1">
          <GymMap points={points} selectedId={selectedGym} onSelect={setSelectedGym} />

          <div className="pointer-events-none absolute left-2 right-2 top-2 z-[1000] flex flex-col items-start gap-1 text-[11px] text-[#171717]">
            <p className="flex gap-2 rounded-full bg-white/90 px-2.5 py-1 shadow">
              <span>
                <span className="mr-1 inline-block size-2.5 rounded-full bg-[#e4572e]" />
                붐빔
              </span>
              <span>
                <span className="mr-1 inline-block size-2.5 rounded-full bg-[#f8a03a]" />
                보통
              </span>
              <span>
                <span className="mr-1 inline-block size-2.5 rounded-full bg-[#3a9d7e]" />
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
          </div>

          {selectedPoint && (
            <section className="absolute inset-x-2 bottom-2 z-[1000] max-h-[60%] overflow-y-auto rounded-2xl border border-black/10 bg-[var(--background)] p-4 shadow-lg dark:border-white/15">
              <header className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">{selectedPoint.name}</h2>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`text-sm tabular-nums ${selectedPoint.level === 'busy' ? 'font-bold text-[#e4572e]' : 'opacity-70'}`}>
                    {selectedPoint.level !== 'none' && `${LEVEL_NAMES[selectedPoint.level]} · `}
                    {totalLabel(selectedPoint.total, selectedBucket)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(selectedPoint.id)}
                    aria-pressed={selectedPoint.favorite}
                    aria-label={`${selectedPoint.name} 즐겨찾기`}
                    className="text-lg"
                  >
                    {selectedPoint.favorite ? '★' : '☆'}
                  </button>
                  <button type="button" onClick={() => setSelectedGym(null)} aria-label="닫기" className="text-sm opacity-60 hover:opacity-100">
                    ✕
                  </button>
                </div>
              </header>
              {usual != null && date && <p className="mt-1 text-xs opacity-70">{usualLabel(date, usual, selectedPoint.total)}</p>}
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

  const gyms: GymWeek[] = settings.favorites
    .filter((id) => buckets.has(id))
    .map((id) => ({ id, name: gymById.get(id)!.name, buckets: buckets.get(id)!, usual: usualWeek(id) }));

  return (
    <main className="mx-auto max-w-md px-4 pb-16 pt-6">
      <header className="mb-4">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold">암장 혼잡도</h1>
          <nav className="flex shrink-0 gap-1 text-sm">
            <button type="button" onClick={() => open('map')} className={pill}>
              지도
            </button>
            <button type="button" onClick={() => open('settings')} className={pill}>
              설정
            </button>
          </nav>
        </div>
        <p className="text-xs opacity-60">소모임·당근 크루 정모 예보예요. 개인 이용객은 빠져 있어요.</p>
        {status}
      </header>

      {/* The static page can't know the saved gyms, so it must not ask to pick some. */}
      {hydrated && !settings.favorites.some((id) => gymById.has(id)) && (
        <section className="space-y-4 py-10 text-center">
          <p className="text-balance break-keep text-sm opacity-70">자주 가는 암장을 고르면 이번 주를 한눈에 비교할 수 있어요.</p>
          <div className="flex justify-center gap-2 text-sm">
            <button type="button" onClick={() => open('gyms')} className="rounded-full bg-[#e4572e] px-4 py-2 font-semibold text-white">
              암장 고르기
            </button>
            <button type="button" onClick={() => open('map')} className="rounded-full border border-black/15 px-4 py-2 dark:border-white/20">
              지도에서 보기
            </button>
          </div>
        </section>
      )}
      {hydrated && gyms.length > 0 && (
        <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-semibold">내 암장</h2>
            <button type="button" onClick={() => open('gyms')} className={`${pill} text-sm`}>
              암장 고르기
            </button>
          </div>
          <FavoritesWeek
            gyms={gyms}
            busyThreshold={settings.busyThreshold}
            onSelect={(gymId, d) => {
              setSelectedGym(gymId);
              setDay(d);
              open('map');
            }}
          />
        </>
      )}
    </main>
  );
}
