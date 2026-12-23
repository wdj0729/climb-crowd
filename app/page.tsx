'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { DayTabs } from '@/components/DayTabs';
import { GymList, type GymRow } from '@/components/GymList';
import type { GymPoint } from '@/components/GymMap';
import { GymPanel } from '@/components/GymPanel';
import { pill } from '@/components/pill';
import { SettingsPanel } from '@/components/SettingsPanel';
import { crowdLevel, dayBuckets, hasRental, headcount, inWindow, isStillFilling, type DayBucket } from '@/lib/crowd';
import { GYMS } from '@/lib/gyms/seed';
import { rowDetail, scrapedLabel, weekdayName } from '@/lib/labels';
import { usualCrowd } from '@/lib/usual';
import { useScreen } from '@/lib/useScreen';
import { useSettings } from '@/lib/useSettings';
import { useWeek } from '@/lib/useWeek';

// Leaflet needs `window`, so the map only ever renders in the browser.
const GymMap = dynamic(() => import('@/components/GymMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-black/5 dark:bg-white/10" />,
});

const gymById = new Map(GYMS.map((g) => [g.id, g]));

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
  const { week, error, now, retry } = useWeek();
  const { view, openSettings, closeSettings, selectedGym, selectGym, closeGym, day, setDay } = useScreen();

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

  const today = date && date === week?.days[0] ? [...buckets.values()].map((bs) => bs[0]) : [];
  // Meetups before the time window were never counted, so nothing changes when they end.
  const someOver = today.some((b) => b.over.some((m) => inWindow(new Date(m.startsAt), settings)));
  const allOver = today.some((b) => b.over.length > 0) && today.every((b) => !b.inWindow.length && !b.outOfWindow.length && !b.untimed.length);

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

  if (view === 'settings') {
    return (
      <SubScreen title="설정" onBack={closeSettings}>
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
          <button type="button" onClick={openSettings} className={`${pill} text-sm`}>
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
            <button type="button" onClick={retry} className={pill}>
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

      {week && date && selectedPoint ? (
        <GymPanel
          gym={selectedPoint}
          naverUrl={gymById.get(selectedPoint.id)!.naverUrl}
          date={date}
          dayName={dayName}
          buckets={buckets.get(selectedPoint.id)!}
          usual={week.days.map((d) => usualCrowd(week.usual, selectedPoint.id, d, settings))}
          busyThreshold={settings.busyThreshold}
          onSelectDay={setDay}
          onToggleFavorite={() => toggleFavorite(selectedPoint.id)}
          onClose={closeGym}
        />
      ) : (
        week && <GymList title={listTitle} rows={rows} onSelect={selectGym} />
      )}
    </main>
  );
}
