import { selectAll, selectOne } from 'css-select';
import { isTag, type AnyNode, type Element } from 'domhandler';
import { DomUtils, parseDocument } from 'htmlparser2';
import { kstFromParts } from '@/lib/time';
import type { RawGroup, RawMeetup } from '@/lib/types';

const BASE = 'https://www.somoim.co.kr';

/** A group page lists only its nearest few meetups. */
export const SOMOIM_PAGE_MEETUPS = 4;

// Somoim's web search ignores the district segment and returns the same ~100 groups for any district,
// so we search a few keywords instead. 볼더링/클밍/암장 return exactly the 클라이밍 list and are left out.
export const SOMOIM_KEYWORDS = ['클라이밍', '클라이밍크루', '실내클라이밍', '볼더'];

export function somoimSearchUrl(keyword: string): string {
  return `${BASE}/groups/search?loc1n=${encodeURIComponent('서울특별시')}&loc2n=${encodeURIComponent('마포구')}&keyword=${encodeURIComponent(keyword)}`;
}

// The keyword searches put groups near the visitor first and stop at 50, so from GitHub's servers they miss many
// Seoul crews. These pages list an area's climbing groups for everyone. Somoim has them for no other part of Seoul;
// crews from 인천 and 수원 often climb in Seoul.
export const SOMOIM_AREA_PAGES = ['강남-클라이밍-모임', '홍대-클라이밍-모임', '인천-클라이밍-모임', '수원-클라이밍-모임'].map((p) => `${BASE}/${encodeURIComponent(p)}`);

const GROUP_PATH = /^\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\d)\/?$/;

/** The group page for any link to the group, such as one shared for a single meetup. */
export function somoimGroupUrl(link: string): string | null {
  if (!URL.canParse(link)) return null;
  const { hostname, pathname } = new URL(link);
  const id = /^(www\.)?somoim\.co\.kr$/.test(hostname) && pathname.match(GROUP_PATH)?.[1];
  return id ? `${BASE}/${id}` : null;
}

/** Group links look like /{uuid}{digit}. */
export function parseSomoimSearch(html: string): string[] {
  const ids = new Set<string>();
  for (const m of html.matchAll(/href="\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\d)"/g)) ids.add(m[1]);
  return [...ids];
}

const all = (selector: string, root: AnyNode) => selectAll<AnyNode, Element>(selector, root);
const first = (selector: string, root: AnyNode) => selectOne<AnyNode, Element>(selector, root);
const text = (node: AnyNode | null) => (node ? DomUtils.textContent(node).trim() : '');

export function parseSomoimGroup(html: string, groupId: string): { group: RawGroup; meetups: RawMeetup[] } {
  const page = parseDocument(html);
  const url = `${BASE}/${groupId}`;
  const group: RawGroup = { source: 'somoim', externalId: groupId, name: text(first('h1', page)), url };

  const heading = all('h2', page).find((el) => text(el).startsWith('정모 일정'));
  // Every real group page has this heading, even with no meetups; without it we got some other page.
  if (!heading) {
    // Somoim answers 200 for a deleted group too, with only this sentence in place of the group.
    if (text(first('main', page)) === '모임을 찾을 수 없습니다.') throw Object.assign(new Error('group not found'), { status: 404 });
    throw new Error('no 정모 일정 section on the page');
  }
  const list = DomUtils.nextElementSibling(heading);
  const cards = list ? list.children.filter(isTag).filter((el) => el.name === 'div') : [];
  // The thumbnail is named {groupId}{YYYYMMDDHHmm}s{n}.png in KST; the visible date is relative ("내일").
  // The time is a plain number without leading zeros: 9:00 is "900" and midnight, also used for no set time, is "0".
  const stamp = new RegExp(`${groupId}(\\d{4})(\\d{2})(\\d{2})(\\d{1,4})s\\d+\\.png`);

  const meetups: RawMeetup[] = [];
  for (const card of cards) {
    const m = all('img', card).map((img) => (img.attribs.src ?? '').match(stamp)).find(Boolean);
    if (!m) continue;
    const [, y, mo, d] = m.map(Number);
    const time = m[4].padStart(4, '0');
    const counts = all('span > span', card).map((el) => text(el));
    const slash = counts.indexOf('/');
    const participants = slash > 0 ? Number(counts[slash - 1]) : 0;
    const capacity = slash > 0 && counts[slash + 1] ? Number(counts[slash + 1]) : null;
    const pin = first('img[src="/i_location2.svg"]', card);
    const beside = pin?.parent && isTag(pin.parent) ? DomUtils.nextElementSibling(pin.parent) : null;
    const place = beside?.name === 'p' ? text(beside) : '';
    meetups.push({
      source: 'somoim',
      externalId: `${groupId}:${m[1]}${m[2]}${m[3]}${time}`,
      groupExternalId: groupId,
      title: text(first('h3', card)),
      startsAt: kstFromParts(y, mo, d, Number(time.slice(0, 2)), Number(time.slice(2))),
      participants: Number.isFinite(participants) ? participants : 0,
      capacity: capacity != null && Number.isFinite(capacity) ? capacity : null,
      placeText: place || null,
      placeLat: null,
      placeLon: null,
      url,
    });
  }
  // The heading counts the listed meetups ("정모 일정 2"). Reading fewer means the page layout changed, and
  // passing that off as "no meetups" would get the stored ones deleted.
  const declared = Number(text(heading).match(/\d+/)?.[0] ?? 0);
  const expected = Math.max(cards.length, Math.min(declared, SOMOIM_PAGE_MEETUPS));
  if (meetups.length < expected) throw new Error(`read ${meetups.length} of ${expected} meetups on the page`);
  return { group, meetups };
}
