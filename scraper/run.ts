import { readFileSync } from 'node:fs';
import path from 'node:path';
import { migrate, neonDb, type Db } from '@/lib/db';
import { matchGym } from '@/lib/gyms/match';
import { BRANDS, GYMS } from '@/lib/gyms/seed';
import {
  countFutureMeetups, deleteMeetups, findVanished, getExtraAliases, lastRunStarts, listGroupsWithFutureMeetups, listKnownGroups,
  recordRun, rematchUnmatched, upsertGroup, upsertMeetups, usualGroupCounts,
} from '@/lib/store';
import type { RawGroup, RawMeetup, Source } from '@/lib/types';
import { daangnGroupUrl, daangnSearchUrl, groupIdFromUrl, parseDaangnGroup, parseDaangnSearch, parseGroupSitemap, type DaangnRegion } from './daangn/parse';
import gyeonggiRegions from './daangn/gyeonggi-regions.json';
import seoulRegions from './daangn/regions.json';
import { parseGroupList } from './group-list';
import { BlockedError, BROWSER_UA, createFetcher, type Fetcher } from './http';
import { isDue } from './schedule';
import {
  parseSomoimGroup, parseSomoimSearch, SOMOIM_AREA_PAGES, SOMOIM_KEYWORDS, SOMOIM_PAGE_MEETUPS, somoimGroupUrl, somoimSearchUrl,
} from './somoim/parse';

export interface ScrapeStats {
  source: Source;
  searches: number;
  searchesFailed: number;
  /** Searches that loaded but listed no group at all. */
  searchesEmpty: number;
  /** Searches answered with a bot check, or skipped after one. */
  searchesBlocked: number;
  groupsFound: number;
  groupsOk: number;
  groupsFailed: number;
  meetups: number;
  matched: number;
  removed: number;
  truncatedGroups: number;
  /** Too many stored meetups vanished at once to believe it, so none were deleted. */
  removalsBlocked: boolean;
}

interface Deps {
  db: Db;
  somoim: Fetcher;
  daangn: Fetcher;
  now: Date;
  log: (m: string) => void;
  /** Extra Daangn group URLs from the group sitemap. */
  daangnSitemapGroups: () => Promise<string[]>;
  /** Group URLs added by hand in each source's groups.txt. */
  listedGroups?: Partial<Record<Source, string[]>>;
}

// Daangn group pages embed only the five most recent meetups.
const DAANGN_EMBEDDED_MEETUPS = 5;

// Crews do cancel, but not most of what is coming up between two runs: that is a parser or site change.
const MAX_REMOVED_SHARE = 0.5;
const MIN_MEETUPS_TO_JUDGE = 10;

// Groups come and go one by one; losing half of them at once means they are no longer being found.
const MIN_GROUPS_SHARE = 0.5;
const MIN_GROUPS_TO_JUDGE = 10;
const USUAL_GROUPS_DAYS = 14;

// Seoul comes first, so a bot check partway through costs the Gyeonggi searches rather than Seoul's.
const DAANGN_REGIONS: DaangnRegion[] = [...seoulRegions, ...gyeonggiRegions];

interface SourcePlan {
  source: Source;
  fetcher: Fetcher;
  /** Search pages to read, each yielding group page URLs. */
  searches: { url: string; groups: (html: string) => string[] }[];
  /** The searches show only some of the groups even when they work, so every known group is visited each run. */
  searchesArePartial: boolean;
  listedGroups: string[];
  extraGroups: () => Promise<string[]>;
  /** Stable group id for a group page URL (the same group can appear under several URL forms). */
  groupId: (url: string) => string;
  parseGroup: (html: string, url: string) => { group: RawGroup; meetups: RawMeetup[] };
  /** Most meetups a group page shows; a full page may be hiding later ones. */
  pageMeetups: number;
}

async function scrapeSource(plan: SourcePlan, deps: Deps, extra: Record<string, string>): Promise<ScrapeStats> {
  const { db, now, log } = deps;
  const stats: ScrapeStats = {
    source: plan.source, searches: plan.searches.length, searchesFailed: 0, searchesEmpty: 0, searchesBlocked: 0,
    groupsFound: 0, groupsOk: 0, groupsFailed: 0, meetups: 0, matched: 0, removed: 0, truncatedGroups: 0,
    removalsBlocked: false,
  };

  const groups = new Map<string, string>(); // group id → page URL
  const add = (url: string) => {
    const id = plan.groupId(url);
    if (!groups.has(id)) groups.set(id, url);
  };
  for (const [i, s] of plan.searches.entries()) {
    try {
      const urls = s.groups(await plan.fetcher.get(s.url));
      if (!urls.length) stats.searchesEmpty++;
      urls.forEach(add);
    } catch (err) {
      if (err instanceof BlockedError) {
        stats.searchesBlocked = plan.searches.length - i;
        break;
      }
      stats.searchesFailed++;
      log(`[${plan.source}] search failed ${s.url}: ${(err as Error).message}`);
    }
  }
  plan.listedGroups.forEach(add);
  try {
    for (const u of await plan.extraGroups()) add(u);
  } catch (err) {
    log(`[${plan.source}] extra group list failed: ${(err as Error).message}`);
  }
  // Every search normally lists groups, but Daangn can answer searches from GitHub's servers with a bot check
  // for days while its group pages keep working. Then the groups found on earlier runs are visited instead.
  const searchesMissed = stats.searchesFailed + stats.searchesEmpty + stats.searchesBlocked;
  if (searchesMissed > 0) log(`[${plan.source}] ${searchesMissed} of ${stats.searches} searches listed no groups; visiting every known group`);
  if (searchesMissed > stats.searches / 2) {
    const why = stats.searchesBlocked ? 'answers with a bot check' : 'is not listing groups';
    log(`::warning::${plan.source} search ${why}, so new groups are not being found`);
  }
  // Groups that dropped out of search results still need a visit so their cancellations are seen.
  const known = plan.searchesArePartial || searchesMissed > 0 ? await listKnownGroups(db, plan.source) : await listGroupsWithFutureMeetups(db, plan.source, now);
  for (const g of known) if (!groups.has(g.externalId)) groups.set(g.externalId, g.url);
  stats.groupsFound = groups.size;
  log(`[${plan.source}] ${groups.size} groups`);

  const futureBefore = await countFutureMeetups(db, plan.source, now);
  const vanished: string[] = [];
  for (const [id, url] of groups) {
    let parsed: { group: RawGroup; meetups: RawMeetup[] };
    try {
      parsed = plan.parseGroup(await plan.fetcher.get(url), url);
    } catch (err) {
      if ((err as { status?: number }).status === 404) {
        // The group no longer exists: its upcoming meetups won't happen.
        vanished.push(...(await findVanished(db, plan.source, id, [], now)));
        stats.groupsOk++;
        log(`[${plan.source}] group gone ${url}`);
        continue;
      }
      stats.groupsFailed++;
      log(`[${plan.source}] group failed ${url}: ${(err as Error).message}`);
      continue;
    }
    const stored = parsed.meetups.map((m) => ({ ...m, gymId: matchGym(m, GYMS, BRANDS, extra) }));
    const truncated = stored.length >= plan.pageMeetups && stored.every((m) => m.startsAt >= now);
    // A truncated list shows the nearest meetups only; leave anything after the last one shown alone.
    const until = truncated ? new Date(Math.max(...stored.map((m) => m.startsAt.getTime()))) : undefined;
    await upsertGroup(db, parsed.group);
    await upsertMeetups(db, parsed.group.externalId, stored, now);
    vanished.push(...(await findVanished(db, plan.source, parsed.group.externalId, stored.map((m) => m.externalId), now, until)));
    stats.groupsOk++;
    stats.meetups += stored.length;
    stats.matched += stored.filter((m) => m.gymId).length;
    if (truncated) {
      stats.truncatedGroups++;
      log(`[${plan.source}] ${url} may have more upcoming meetups than the page shows`);
    }
  }

  // Deleting waits until every page is read, so a source-wide problem can't wipe the week group by group.
  if (futureBefore >= MIN_MEETUPS_TO_JUDGE && vanished.length > futureBefore * MAX_REMOVED_SHARE) {
    stats.removalsBlocked = true;
    log(`[${plan.source}] ${vanished.length} of ${futureBefore} upcoming meetups vanished at once; keeping them`);
  } else {
    await deleteMeetups(db, plan.source, vanished);
    stats.removed = vanished.length;
  }
  log(`[${plan.source}] ${JSON.stringify(stats)}`);
  return stats;
}

/**
 * A run counts as successful only if every source found groups and meetups, most searches and group pages
 * loaded, the stored meetups didn't vanish en masse, and the number of groups didn't collapse.
 */
export function runOk(stats: ScrapeStats[], usualGroups: Partial<Record<Source, number>> = {}): boolean {
  const collapsed = (s: ScrapeStats) => {
    const usual = usualGroups[s.source] ?? 0;
    return usual >= MIN_GROUPS_TO_JUDGE && s.groupsFound < usual * MIN_GROUPS_SHARE;
  };
  return stats.every(
    (s) =>
      !collapsed(s) && s.groupsFound > 0 && s.meetups > 0 && !s.removalsBlocked &&
      s.groupsFailed / s.groupsFound < 0.5 && (s.searches === 0 || s.searchesFailed / s.searches < 0.5),
  );
}

export async function runScrape(deps: Deps): Promise<ScrapeStats[]> {
  const extra = await getExtraAliases(deps.db);
  const somoim: SourcePlan = {
    source: 'somoim',
    fetcher: deps.somoim,
    searches: [...SOMOIM_KEYWORDS.map(somoimSearchUrl), ...SOMOIM_AREA_PAGES].map((url) => ({
      url,
      groups: (html) => parseSomoimSearch(html).map((id) => `https://www.somoim.co.kr/${id}`),
    })),
    searchesArePartial: true,
    listedGroups: deps.listedGroups?.somoim ?? [],
    extraGroups: async () => [],
    groupId: (url) => new URL(url).pathname.slice(1),
    parseGroup: (html, url) => parseSomoimGroup(html, new URL(url).pathname.slice(1)),
    pageMeetups: SOMOIM_PAGE_MEETUPS,
  };
  const daangn: SourcePlan = {
    source: 'daangn',
    fetcher: deps.daangn,
    searches: DAANGN_REGIONS.map((r) => ({
      url: daangnSearchUrl(r),
      groups: (html) => parseDaangnSearch(html).map((g) => g.url),
    })),
    searchesArePartial: false,
    listedGroups: deps.listedGroups?.daangn ?? [],
    extraGroups: deps.daangnSitemapGroups,
    groupId: groupIdFromUrl,
    parseGroup: parseDaangnGroup,
    pageMeetups: DAANGN_EMBEDDED_MEETUPS,
  };
  // Different hosts, so the two sources can run side by side; each host still sees one request at a time.
  const stats = await Promise.all([scrapeSource(somoim, deps, extra), scrapeSource(daangn, deps, extra)]);
  await rematchUnmatched(deps.db);
  return stats;
}

async function daangnSitemapGroups(): Promise<string[]> {
  const res = await fetch('https://www.daangn.com/kr/group/sitemap-detail.xml.gz', { headers: { 'User-Agent': BROWSER_UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseGroupSitemap(Buffer.from(await res.arrayBuffer()));
}

function readGroupList(source: Source, toUrl: (link: string) => string | null): string[] {
  const { urls, invalid } = parseGroupList(readFileSync(path.join(import.meta.dirname, source, 'groups.txt'), 'utf8'), toUrl);
  for (const line of invalid) console.log(`::warning::${source}/groups.txt: not a group link, skipped: ${line}`);
  return urls;
}

async function openDb(dry: boolean): Promise<Db> {
  if (dry) {
    const { PGlite } = await import('@electric-sql/pglite');
    const pg = new PGlite('./.scrape-dry');
    return { query: async (text, params = []) => (await pg.query(text, params)).rows as never };
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return neonDb(url);
}

async function main() {
  const dry = process.argv.includes('--dry');
  const db = await openDb(dry);
  await migrate(db);
  const startedAt = new Date();
  if (process.argv.includes('--if-due') && !isDue(startedAt, await lastRunStarts(db))) {
    console.log('already scraped for this time slot, skipping');
    return;
  }
  let stats: ScrapeStats[] = [];
  let ok = false;
  try {
    stats = await runScrape({
      db,
      somoim: createFetcher({ delayMs: 1000, userAgent: BROWSER_UA }),
      daangn: createFetcher({ delayMs: 1000, userAgent: BROWSER_UA }),
      now: startedAt,
      log: (m) => console.log(m),
      daangnSitemapGroups,
      listedGroups: { somoim: readGroupList('somoim', somoimGroupUrl), daangn: readGroupList('daangn', daangnGroupUrl) },
    });
    const usualGroups = await usualGroupCounts(db, new Date(startedAt.getTime() - USUAL_GROUPS_DAYS * 24 * 60 * 60 * 1000));
    console.log(`usual groups per run: ${JSON.stringify(usualGroups)}`);
    ok = runOk(stats, usualGroups);
  } finally {
    const finishedAt = new Date();
    await recordRun(db, { startedAt, finishedAt, ok, stats });
    console.log(`done in ${Math.round((finishedAt.getTime() - startedAt.getTime()) / 60000)} min, ok=${ok}`);
  }
  if (!ok) process.exit(1);
}

if (process.argv[1]?.endsWith('run.ts')) main();
