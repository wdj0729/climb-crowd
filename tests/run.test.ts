import { describe, expect, it } from 'vitest';
import type { Db } from '@/lib/db';
import { countFutureMeetups, listWeekMeetups, upsertGroup, upsertMeetups } from '@/lib/store';
import { daangnSearchUrl } from '@/scraper/daangn/parse';
import gyeonggiRegions from '@/scraper/daangn/gyeonggi-regions.json';
import seoulRegions from '@/scraper/daangn/regions.json';
import { BlockedError, type Fetcher } from '@/scraper/http';
import { runOk, runScrape } from '@/scraper/run';
import { SOMOIM_AREA_PAGES, SOMOIM_KEYWORDS, SOMOIM_PAGE_MEETUPS, somoimSearchUrl } from '@/scraper/somoim/parse';
import { fixture } from './helpers/fixture';
import { testDb } from './helpers/pglite';

const CLIMB = '01bc91bf-acf3-46ff-a23d-f394c572d6341';
const BOARD = '0306535c-36bc-11ee-88e0-0ac117cfe3691';
const EMPTY = '01105740-1371-4135-89da-c687b329dd0c1';
const BROKEN = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee1';
const DAANGN_GROUP = 'https://www.daangn.com/kr/group/%ED%81%B4%EB%9D%BC%EC%9D%B4%EB%B0%8D-%EB%AA%A8%EC%9E%84-b7nnwocr7gc5/';

const somoimSearch = `<a href="/${CLIMB}">a</a><a href="/${BOARD}">b</a><a href="/${EMPTY}">c</a><a href="/${BROKEN}">d</a>`;
const daangnSearch = `<script type="application/ld+json">${JSON.stringify({
  '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', url: DAANGN_GROUP, name: '클라이밍 모임' }],
})}</script>`;

const regions = [...seoulRegions, ...gyeonggiRegions];

function fakeFetcher(pages: Record<string, string | Error>, fallback = '<html></html>') {
  const calls: string[] = [];
  const fetcher: Fetcher = {
    async get(url) {
      calls.push(url);
      const page = pages[url] ?? fallback;
      if (page instanceof Error) throw page;
      return page;
    },
  };
  return { fetcher, calls };
}

function fakes() {
  const somoim = fakeFetcher({
    [somoimSearchUrl(SOMOIM_KEYWORDS[0])]: somoimSearch,
    [somoimSearchUrl(SOMOIM_KEYWORDS[1])]: somoimSearch,
    [`https://www.somoim.co.kr/${CLIMB}`]: fixture('somoim-group-climb.html'),
    [`https://www.somoim.co.kr/${BOARD}`]: fixture('somoim-group-boardgame.html'),
    [`https://www.somoim.co.kr/${EMPTY}`]: fixture('somoim-group-empty.html'),
    [`https://www.somoim.co.kr/${BROKEN}`]: new Error('timeout'),
  });
  const daangn = fakeFetcher({
    [daangnSearchUrl(regions[0])]: daangnSearch,
    [daangnSearchUrl(regions[1])]: daangnSearch,
    [DAANGN_GROUP]: fixture('daangn-group-climbing.html'),
  });
  return { somoim, daangn };
}

const NOW = new Date('2026-10-23T00:00:00Z');
const quiet = () => {};

describe('runScrape', () => {
  it('visits each group once even when several searches list it', async () => {
    const db = await testDb();
    const { somoim, daangn } = fakes();
    await runScrape({ db, somoim: somoim.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [DAANGN_GROUP] });
    const counts = new Map<string, number>();
    for (const c of [...somoim.calls, ...daangn.calls]) counts.set(c, (counts.get(c) ?? 0) + 1);
    expect([...counts.values()].every((n) => n === 1)).toBe(true);
    expect(somoim.calls).toContain(`https://www.somoim.co.kr/${CLIMB}`);
    expect(daangn.calls).toContain(DAANGN_GROUP);
    expect(somoim.calls.filter((c) => c.includes('/groups/search/'))).toHaveLength(SOMOIM_KEYWORDS.length);
  });

  it('searches daangn in Seoul first, then in Gyeonggi', async () => {
    const db = await testDb();
    const { somoim, daangn } = fakes();
    await runScrape({ db, somoim: somoim.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [] });
    expect(daangn.calls.filter((c) => c.includes('/search/group/'))).toEqual(regions.map(daangnSearchUrl));
  });

  it('stores matched and unmatched meetups and keeps going past a broken group', async () => {
    const db = await testDb();
    await upsertGroup(db, { source: 'somoim', externalId: BROKEN, name: 'old', url: 'u' });
    await upsertMeetups(db, BROKEN, [{
      source: 'somoim', externalId: `${BROKEN}:202610251900`, groupExternalId: BROKEN, title: 't', startsAt: new Date('2026-10-25T10:00:00Z'),
      participants: 3, capacity: null, placeText: null, placeLat: null, placeLon: null, url: 'u', gymId: 'theclimb-gangnam',
    }], NOW);
    const { somoim, daangn } = fakes();

    const stats = await runScrape({ db, somoim: somoim.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [] });

    const s = stats.find((x) => x.source === 'somoim')!;
    expect(s).toMatchObject({ groupsFound: 4, groupsOk: 3, groupsFailed: 1, meetups: 3, matched: 1 });
    const week = await listWeekMeetups(db, NOW, new Date('2026-11-05T00:00:00Z'));
    expect(week.map((m) => [m.id, m.gymId])).toEqual(expect.arrayContaining([
      [`somoim:${CLIMB}:202610241400`, 'climbingpark-jongno'],
      [`somoim:${BROKEN}:202610251900`, 'theclimb-gangnam'],
      ['daangn:306253610', 'theclimb-seongsu'],
    ]));
    const unmatched = (await db.query<{ place_text: string }>(`select place_text from meetups where gym_id is null`)).map((r) => r.place_text);
    expect(unmatched).toEqual(expect.arrayContaining(['석촌 푸른하늘', '공지']));
  });

  it('flags daangn groups whose five embedded meetups are all upcoming', async () => {
    const db = await testDb();
    const { somoim, daangn } = fakes();
    const stats = await runScrape({ db, somoim: somoim.fetcher, daangn: daangn.fetcher, now: new Date('2026-10-01T00:00:00Z'), log: quiet, daangnSitemapGroups: async () => [] });
    expect(stats.find((x) => x.source === 'daangn')!.truncatedGroups).toBe(1);
  });

  it('runs both sources at the same time', async () => {
    const db = await testDb();
    const { somoim, daangn } = fakes();
    let daangnStarted!: () => void;
    const started = new Promise<void>((r) => { daangnStarted = r; });
    const gatedSomoim: Fetcher = {
      async get(url) {
        await Promise.race([started, new Promise((_, rej) => setTimeout(() => rej(new Error('sources ran sequentially')), 500))]);
        return somoim.fetcher.get(url);
      },
    };
    const signallingDaangn: Fetcher = { async get(url) { daangnStarted(); return daangn.fetcher.get(url); } };
    const stats = await runScrape({ db, somoim: gatedSomoim, daangn: signallingDaangn, now: NOW, log: quiet, daangnSitemapGroups: async () => [] });
    expect(stats.find((x) => x.source === 'somoim')!.groupsOk).toBe(3);
  });
});

describe('runScrape: discovery and failures', () => {
  it('fetches a daangn group once when search and sitemap use different URL forms', async () => {
    const db = await testDb();
    const { somoim, daangn } = fakes();
    const idOnly = 'https://www.daangn.com/kr/group/b7nnwocr7gc5/';
    const searchWithIdUrl = daangnSearch.replace(JSON.stringify(DAANGN_GROUP).slice(1, -1), idOnly);
    const d = fakeFetcher({ [daangnSearchUrl(regions[0])]: searchWithIdUrl, [idOnly]: fixture('daangn-group-climbing.html'), [DAANGN_GROUP]: fixture('daangn-group-climbing.html') });
    await runScrape({ db, somoim: somoim.fetcher, daangn: d.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [DAANGN_GROUP] });
    expect(d.calls.filter((c) => c.includes('b7nnwocr7gc5'))).toHaveLength(1);
    void daangn;
  });

  it('visits listed daangn groups even when search and sitemap give nothing', async () => {
    const db = await testDb();
    const { somoim } = fakes();
    const d = fakeFetcher({ [DAANGN_GROUP]: fixture('daangn-group-climbing.html') });
    const stats = await runScrape({
      db, somoim: somoim.fetcher, daangn: d.fetcher, now: NOW, log: quiet,
      daangnSitemapGroups: async () => { throw new Error('HTTP 500'); }, listedGroups: { daangn: [DAANGN_GROUP, DAANGN_GROUP] },
    });
    expect(d.calls.filter((c) => c === DAANGN_GROUP)).toHaveLength(1);
    expect(stats.find((x) => x.source === 'daangn')).toMatchObject({ groupsFound: 1, groupsOk: 1 });
    const ids = (await listWeekMeetups(db, NOW, new Date('2026-11-05T00:00:00Z'))).map((m) => m.id);
    expect(ids).toContain('daangn:306253610');
  });

  it("visits somoim groups from the area pages and the list that keyword searches don't show", async () => {
    const { daangn } = fakes();
    const s = fakeFetcher({
      [SOMOIM_AREA_PAGES[0]]: `<a href="/${CLIMB}">a</a>`,
      [`https://www.somoim.co.kr/${CLIMB}`]: fixture('somoim-group-climb.html'),
      [`https://www.somoim.co.kr/${BOARD}`]: fixture('somoim-group-boardgame.html'),
    });
    const stats = await runScrape({
      db: await testDb(), somoim: s.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [],
      listedGroups: { somoim: [`https://www.somoim.co.kr/${BOARD}`] },
    });
    expect(stats.find((x) => x.source === 'somoim')).toMatchObject({ searches: SOMOIM_KEYWORDS.length + SOMOIM_AREA_PAGES.length, groupsFound: 2, groupsOk: 2 });
  });

  it('revisits known groups that searches no longer list, and clears a group that is gone', async () => {
    const db = await testDb();
    const lost = 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee1';
    await upsertGroup(db, { source: 'somoim', externalId: lost, name: 'lost', url: `https://www.somoim.co.kr/${lost}` });
    await upsertMeetups(db, lost, [{
      source: 'somoim', externalId: `${lost}:202610251900`, groupExternalId: lost, title: 't', startsAt: new Date('2026-10-25T10:00:00Z'),
      participants: 3, capacity: null, placeText: null, placeLat: null, placeLon: null, url: 'u', gymId: 'theclimb-gangnam',
    }], NOW);
    const { daangn } = fakes();
    const s = fakeFetcher({ [`https://www.somoim.co.kr/${lost}`]: Object.assign(new Error('HTTP 404'), { status: 404 }) });
    await runScrape({ db, somoim: s.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [] });
    expect(s.calls).toContain(`https://www.somoim.co.kr/${lost}`);
    const ids = (await listWeekMeetups(db, NOW, new Date('2026-11-05T00:00:00Z'))).map((m) => m.id);
    expect(ids.some((id) => id.includes(lost))).toBe(false);
  });

  it('drops the upcoming meetups of a deleted somoim group and keeps the past ones', async () => {
    const db = await testDb();
    const meetup = (startsAt: Date, id: string) => ({
      source: 'somoim' as const, externalId: `${BROKEN}:${id}`, groupExternalId: BROKEN, title: 't', startsAt,
      participants: 3, capacity: null, placeText: null, placeLat: null, placeLon: null, url: 'u', gymId: 'theclimb-gangnam',
    });
    await upsertGroup(db, { source: 'somoim', externalId: BROKEN, name: 'gone', url: `https://www.somoim.co.kr/${BROKEN}` });
    await upsertMeetups(db, BROKEN, [meetup(new Date('2026-10-20T10:00:00Z'), 'past'), meetup(new Date('2026-10-25T10:00:00Z'), 'coming')], NOW);
    const { daangn } = fakes();
    const s = fakeFetcher({ [`https://www.somoim.co.kr/${BROKEN}`]: fixture('somoim-group-gone.html') });
    const stats = await runScrape({ db, somoim: s.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [] });
    expect(stats.find((x) => x.source === 'somoim')).toMatchObject({ groupsOk: 1, groupsFailed: 0, removed: 1 });
    const left = await listWeekMeetups(db, new Date('2026-10-01T00:00:00Z'), new Date('2026-11-05T00:00:00Z'));
    expect(left.filter((m) => m.source === 'somoim').map((m) => m.id)).toEqual([`somoim:${BROKEN}:past`]);
  });

  it('counts failed searches', async () => {
    const db = await testDb();
    const { daangn } = fakes();
    const s = fakeFetcher({ [somoimSearchUrl(SOMOIM_KEYWORDS[0])]: new Error('timeout') });
    const stats = await runScrape({ db, somoim: s.fetcher, daangn: daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [] });
    expect(stats.find((x) => x.source === 'somoim')!.searchesFailed).toBe(1);
  });
});

describe('runScrape: searches that come back empty', () => {
  // Daangn answers 200 with "검색 결과가 없어요" when it stops serving searches, just like a real empty result.
  const known = 'https://www.daangn.com/kr/group/knownidlegrp/';
  const idleGroup = async (db: Db) => upsertGroup(db, { source: 'daangn', externalId: 'knownidlegrp', name: 'idle', url: known });
  const scrape = async (db: Db, daangn: Fetcher, log = quiet as (m: string) => void) =>
    (await runScrape({ db, somoim: fakes().somoim.fetcher, daangn, now: NOW, log, daangnSitemapGroups: async () => [] }))
      .find((s) => s.source === 'daangn')!;
  const everySearch = (page: string | Error) => Object.fromEntries(regions.map((r) => [daangnSearchUrl(r), page]));

  it('visits every known group, even one without upcoming meetups', async () => {
    const db = await testDb();
    await idleGroup(db);
    const d = fakeFetcher({ [known]: fixture('daangn-group-climbing.html') });
    const s = await scrape(db, d.fetcher);
    expect(d.calls).toContain(known);
    expect(s).toMatchObject({ searchesEmpty: regions.length, searchesFailed: 0, groupsFound: 1, meetups: 5 });
  });

  it('stops searching once a bot check answers, and still visits every known group', async () => {
    const db = await testDb();
    await upsertGroup(db, { source: 'daangn', externalId: 'b7nnwocr7gc5', name: 'old', url: DAANGN_GROUP });
    const { somoim } = fakes();
    const daangn = fakeFetcher({
      ...Object.fromEntries(regions.map((r) => [daangnSearchUrl(r), new BlockedError(daangnSearchUrl(r))])),
      [DAANGN_GROUP]: fixture('daangn-group-climbing.html'),
    });
    const lines: string[] = [];
    const [, s] = await runScrape({ db, somoim: somoim.fetcher, daangn: daangn.fetcher, now: NOW, log: (l) => lines.push(l), daangnSitemapGroups: async () => [] });
    expect(daangn.calls).toEqual([daangnSearchUrl(regions[0]), DAANGN_GROUP]);
    expect(s).toMatchObject({ searchesBlocked: regions.length, searchesFailed: 0, searchesEmpty: 0, groupsFound: 1 });
    expect(lines.filter((l) => l.startsWith('::warning::') && l.includes('bot check'))).toHaveLength(1);
  });

  it('visits every known group when a search fails', async () => {
    const db = await testDb();
    await idleGroup(db);
    const d = fakeFetcher({ ...everySearch(daangnSearch), [daangnSearchUrl(regions[0])]: new Error('timeout'), [DAANGN_GROUP]: fixture('daangn-group-climbing.html'), [known]: fixture('daangn-group-climbing.html') });
    await scrape(db, d.fetcher);
    expect(d.calls).toContain(known);
  });

  it('leaves idle known groups alone while every search works', async () => {
    const db = await testDb();
    await idleGroup(db);
    const d = fakeFetcher({ ...everySearch(daangnSearch), [DAANGN_GROUP]: fixture('daangn-group-climbing.html') });
    const s = await scrape(db, d.fetcher);
    expect(d.calls).not.toContain(known);
    expect(s.searchesEmpty).toBe(0);
  });

  it('visits idle known somoim groups even while every search works, since those show only some groups', async () => {
    const db = await testDb();
    const idle = `https://www.somoim.co.kr/${EMPTY}`;
    await upsertGroup(db, { source: 'somoim', externalId: EMPTY, name: 'idle', url: idle });
    const page = `<a href="/${CLIMB}">a</a>`;
    const s = fakeFetcher({
      ...Object.fromEntries([...SOMOIM_KEYWORDS.map(somoimSearchUrl), ...SOMOIM_AREA_PAGES].map((u) => [u, page])),
      [`https://www.somoim.co.kr/${CLIMB}`]: fixture('somoim-group-climb.html'), [idle]: fixture('somoim-group-empty.html'),
    });
    const lines: string[] = [];
    const stats = await runScrape({ db, somoim: s.fetcher, daangn: fakes().daangn.fetcher, now: NOW, log: (l) => lines.push(l), daangnSitemapGroups: async () => [] });
    expect(s.calls.filter((c) => c === idle)).toHaveLength(1);
    expect(stats.find((x) => x.source === 'somoim')).toMatchObject({ searchesEmpty: 0, groupsFound: 2, groupsOk: 2 });
    expect(lines.filter((l) => l.includes('[somoim]') && l.includes('listed no groups'))).toEqual([]);
  });

  it('raises a GitHub Actions warning when most searches gave nothing', async () => {
    const lines: string[] = [];
    await scrape(await testDb(), fakeFetcher({}).fetcher, (m) => lines.push(m));
    expect(lines.filter((l) => l.startsWith('::warning::') && l.includes('daangn'))).toHaveLength(1);
  });
});

describe('runScrape: cancellations', () => {
  const inDays = (n: number) => new Date(NOW.getTime() + n * 24 * 60 * 60 * 1000);
  const run = async (db: Db, somoim: Fetcher) =>
    (await runScrape({ db, somoim, daangn: fakes().daangn.fetcher, now: NOW, log: quiet, daangnSitemapGroups: async () => [] }))
      .find((s) => s.source === 'somoim')!;
  const store = async (db: Db, group: string, ids: string[]) => {
    await upsertGroup(db, { source: 'somoim', externalId: group, name: group, url: `https://www.somoim.co.kr/${group}` });
    await upsertMeetups(db, group, ids.map((id, i) => ({
      source: 'somoim', externalId: `${group}:${id}`, groupExternalId: group, title: 't', startsAt: inDays(i + 1),
      participants: 3, capacity: null, placeText: null, placeLat: null, placeLon: null, url: 'u', gymId: 'theclimb-gangnam',
    })), NOW);
  };
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`);
  const emptyPage = fixture('somoim-group-empty.html');

  it('removes a few cancelled meetups', async () => {
    const db = await testDb();
    await store(db, EMPTY, ids(2));
    await store(db, BROKEN, ids(10));
    const s = await run(db, fakes().somoim.fetcher);
    expect(s).toMatchObject({ removed: 2, removalsBlocked: false });
    expect(await countFutureMeetups(db, 'somoim', NOW)).toBe(10 + 3);
  });

  it('keeps everything when most upcoming meetups vanish at once', async () => {
    const db = await testDb();
    const groups = ['a', 'b', 'c'].map((c) => `${c.repeat(8)}-bbbb-cccc-dddd-eeeeeeeeeeee1`);
    for (const g of groups) await store(db, g, ids(4));
    const s = await run(db, fakeFetcher({}, emptyPage).fetcher);
    expect(s).toMatchObject({ removed: 0, removalsBlocked: true });
    expect(await countFutureMeetups(db, 'somoim', NOW)).toBe(12);
  });

  it("leaves meetups after a full page's last one alone", async () => {
    const db = await testDb();
    const card = (d: number) =>
      `<div><img src="https://x/${CLIMB}202610${d}1900s1.png"><h3>클팍 종로</h3></div>`;
    const page = `<h1>g</h1><h2>정모 일정 4</h2><div>${[24, 25, 26, 27].map(card).join('')}</div>`;
    expect(SOMOIM_PAGE_MEETUPS).toBe(4);
    await store(db, CLIMB, ids(8)); // through 10/31; the page reaches 10/27 19:00 KST
    const s = await run(db, fakeFetcher({ [somoimSearchUrl(SOMOIM_KEYWORDS[0])]: `<a href="/${CLIMB}">a</a>`, [`https://www.somoim.co.kr/${CLIMB}`]: page }).fetcher);
    expect(s).toMatchObject({ truncatedGroups: 1, removed: 4 });
    expect(await countFutureMeetups(db, 'somoim', NOW)).toBe(4 + 4);
  });
});

describe('runOk', () => {
  const base = { groupsFound: 10, groupsOk: 10, groupsFailed: 0, meetups: 5, matched: 2, removed: 0, truncatedGroups: 0, removalsBlocked: false, searches: 4, searchesFailed: 0, searchesEmpty: 0, searchesBlocked: 0 };

  it('is ok when every source mostly worked', () => {
    expect(runOk([{ ...base, source: 'somoim' }, { ...base, source: 'daangn' }])).toBe(true);
  });

  it('fails when one source failed even if the other was fine', () => {
    expect(runOk([{ ...base, source: 'somoim', groupsOk: 0, groupsFailed: 10 }, { ...base, source: 'daangn', groupsFound: 40, groupsOk: 40 }])).toBe(false);
  });

  it('fails when most searches of a source failed', () => {
    expect(runOk([{ ...base, source: 'somoim' }, { ...base, source: 'daangn', searches: 25, searchesFailed: 25 }])).toBe(false);
  });

  it('fails when a source had groups but no meetups at all, or lost most of them at once', () => {
    expect(runOk([{ ...base, source: 'somoim', meetups: 0 }, { ...base, source: 'daangn' }])).toBe(false);
    expect(runOk([{ ...base, source: 'somoim', removalsBlocked: true }, { ...base, source: 'daangn' }])).toBe(false);
  });

  it('fails when a source found no groups', () => {
    expect(runOk([{ ...base, source: 'somoim', groupsFound: 0, groupsOk: 0 }, { ...base, source: 'daangn' }])).toBe(false);
  });

  it('fails when a source found less than half its usual groups', () => {
    const stats = [{ ...base, source: 'somoim' as const }, { ...base, source: 'daangn' as const, groupsFound: 29, groupsOk: 29 }];
    expect(runOk(stats, { daangn: 250 })).toBe(false);
    expect(runOk(stats, { daangn: 50 })).toBe(true);
  });

  it('does not judge the group count while the usual one is unknown or tiny', () => {
    const stats = [{ ...base, source: 'somoim' as const, groupsFound: 2, groupsOk: 2 }];
    expect(runOk(stats, {})).toBe(true);
    expect(runOk(stats, { somoim: 6 })).toBe(true);
  });
});
