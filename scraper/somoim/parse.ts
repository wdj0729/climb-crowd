import * as cheerio from 'cheerio';
import { kstFromParts } from '@/lib/time';
import type { RawGroup, RawMeetup } from '@/lib/types';

export { SEOUL_DISTRICTS } from './districts';

const BASE = 'https://www.somoim.co.kr';

/** A group page lists only its nearest few meetups. */
export const SOMOIM_PAGE_MEETUPS = 4;

// Somoim's web search ignores the district segment and returns the same ~100 groups for any district,
// so we search a few keywords instead. 볼더링/클밍/암장 return exactly the 클라이밍 list and are left out.
export const SOMOIM_KEYWORDS = ['클라이밍', '클라이밍크루', '실내클라이밍', '볼더'];

export function somoimSearchUrl(keyword: string): string {
  return `${BASE}/groups/search/${encodeURIComponent('서울특별시')}/${encodeURIComponent('마포구')}/${encodeURIComponent(keyword)}`;
}

/** Group links look like /{uuid}{digit}. */
export function parseSomoimSearch(html: string): string[] {
  const ids = new Set<string>();
  for (const m of html.matchAll(/href="\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\d)"/g)) ids.add(m[1]);
  return [...ids];
}

export function parseSomoimGroup(html: string, groupId: string): { group: RawGroup; meetups: RawMeetup[] } {
  const $ = cheerio.load(html);
  const url = `${BASE}/${groupId}`;
  const group: RawGroup = { source: 'somoim', externalId: groupId, name: $('h1').first().text().trim(), url };

  const heading = $('h2').filter((_, el) => $(el).text().trim().startsWith('정모 일정')).first();
  // Every real group page has this heading, even with no meetups; without it we got some other page.
  if (!heading.length) throw new Error('no 정모 일정 section on the page');
  const cards = heading.next().children('div');
  // The thumbnail is named {groupId}{YYYYMMDDHHmm}s{n}.png in KST; the visible date is relative ("내일").
  // The time is a plain number without leading zeros: 9:00 is "900" and midnight, also used for no set time, is "0".
  const stamp = new RegExp(`${groupId}(\\d{4})(\\d{2})(\\d{2})(\\d{1,4})s\\d+\\.png`);

  const meetups: RawMeetup[] = [];
  cards.each((_, el) => {
    const card = $(el);
    const m = card.find('img').toArray().map((img) => $(img).attr('src') ?? '').map((src) => src.match(stamp)).find(Boolean);
    if (!m) return;
    const [, y, mo, d] = m.map(Number);
    const time = m[4].padStart(4, '0');
    const counts = card.find('span > span').toArray().map((s) => $(s).text().trim());
    const slash = counts.indexOf('/');
    const participants = slash > 0 ? Number(counts[slash - 1]) : 0;
    const capacity = slash > 0 && counts[slash + 1] ? Number(counts[slash + 1]) : null;
    const place = card.find('img[src="/i_location2.svg"]').parent().next('p').text().trim();
    meetups.push({
      source: 'somoim',
      externalId: `${groupId}:${m[1]}${m[2]}${m[3]}${time}`,
      groupExternalId: groupId,
      title: card.find('h3').first().text().trim(),
      startsAt: kstFromParts(y, mo, d, Number(time.slice(0, 2)), Number(time.slice(2))),
      participants: Number.isFinite(participants) ? participants : 0,
      capacity: capacity != null && Number.isFinite(capacity) ? capacity : null,
      placeText: place || null,
      placeLat: null,
      placeLon: null,
      url,
    });
  });
  // The heading counts the listed meetups ("정모 일정 2"). Reading fewer means the page layout changed, and
  // passing that off as "no meetups" would get the stored ones deleted.
  const declared = Number(heading.text().match(/\d+/)?.[0] ?? 0);
  const expected = Math.max(cards.length, Math.min(declared, SOMOIM_PAGE_MEETUPS));
  if (meetups.length < expected) throw new Error(`read ${meetups.length} of ${expected} meetups on the page`);
  return { group, meetups };
}
