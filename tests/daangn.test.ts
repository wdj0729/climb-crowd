import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { daangnSearchUrl, parseDaangnGroup, parseDaangnSearch, parseGroupList, parseGroupSitemap, type DaangnRegion } from '@/scraper/daangn/parse';
import { SEOUL_DISTRICTS } from '@/scraper/somoim/districts';
import regions from '@/scraper/daangn/regions.json';
import { fixture } from './helpers/fixture';

const GROUP_URL = 'https://www.daangn.com/kr/group/%ED%81%B4%EB%9D%BC%EC%9D%B4%EB%B0%8D-%EB%AA%A8%EC%9E%84-b7nnwocr7gc5/';

describe('daangn search', () => {
  it('builds a district search url', () => {
    expect(decodeURIComponent(daangnSearchUrl({ name: '강남구', id: 381 }))).toBe(
      'https://www.daangn.com/kr/search/group/?in=강남구-381&q=클라이밍',
    );
  });

  it('reads groups from the JSON-LD list', () => {
    const groups = parseDaangnSearch(fixture('daangn-search-seoul.html'));
    expect(groups).toHaveLength(29);
    expect(groups.map((g) => g.name)).toContain('직장인 클라이밍');
    expect(groups.every((g) => g.url.startsWith('https://www.daangn.com/kr/group/'))).toBe(true);
  });
});

describe('daangn group page', () => {
  const { group, meetups } = parseDaangnGroup(fixture('daangn-group-climbing.html'), GROUP_URL);

  it('reads the group', () => {
    expect(group).toEqual({ source: 'daangn', externalId: 'b7nnwocr7gc5', name: '클라이밍 모임', url: GROUP_URL });
  });

  it('reads embedded meetups', () => {
    expect(meetups).toHaveLength(5);
    expect(meetups.find((m) => m.externalId === '306253610')).toMatchObject({
      groupExternalId: 'b7nnwocr7gc5',
      title: '성수 더클라임 낮클',
      startsAt: new Date('2026-10-23T05:00:00Z'),
      participants: 2,
      capacity: 4,
      placeText: null,
      placeLat: null,
    });
  });

  it('keeps place tags with coordinates', () => {
    expect(meetups.find((m) => m.externalId === '306184490')).toMatchObject({
      placeText: '피커스클라이밍신촌',
      placeLat: 37.5565639285478,
      placeLon: 126.940328119434,
    });
  });
});

describe('Seoul region ids', () => {
  const list = regions as DaangnRegion[];

  it('covers exactly the 25 districts', () => {
    expect(list).toHaveLength(25);
    expect(new Set(list.map((r) => r.name))).toEqual(new Set(SEOUL_DISTRICTS));
  });

  it('has known ids', () => {
    expect(list).toEqual(expect.arrayContaining([
      { name: '강남구', id: 381 }, { name: '서초구', id: 362 }, { name: '관악구', id: 340 }, { name: '강서구', id: 257 },
    ]));
  });
});

describe('daangn group sitemap', () => {
  const xml = `<urlset><url><loc>https://www.daangn.com/kr/group/%ED%81%B4%EB%9D%BC%EC%9D%B4%EB%B0%8D-%EB%AA%A8%EC%9E%84-abc/</loc></url>
    <url><loc>https://www.daangn.com/kr/group/%EB%B3%BC%EB%A7%81-xyz/</loc></url></urlset>`;

  it('reads climbing groups from a gzipped sitemap', async () => {
    const { gzipSync } = await import('node:zlib');
    expect(parseGroupSitemap(gzipSync(xml))).toEqual(['https://www.daangn.com/kr/group/%ED%81%B4%EB%9D%BC%EC%9D%B4%EB%B0%8D-%EB%AA%A8%EC%9E%84-abc/']);
  });

  it('reads an already-decompressed sitemap', () => {
    expect(parseGroupSitemap(Buffer.from(xml))).toHaveLength(1);
  });
});

describe('daangn page sanity', () => {
  it('throws on a page that is not a group page', () => {
    expect(() => parseDaangnGroup('<html><body>잠시 후 다시 시도해 주세요</body></html>', GROUP_URL)).toThrow(/group data/);
  });

  it('reads a real group without meetups as empty', () => {
    const html = fixture('daangn-group-climbing.html').replace(/"meetups":\[[\s\S]*?"CommunityGroupMeetup"\}\]/, '"meetups":[]');
    expect(parseDaangnGroup(html, GROUP_URL).meetups).toEqual([]);
  });
});

describe('daangn group list', () => {
  it('reads one link per line, skipping notes and blank lines', () => {
    const { urls, invalid } = parseGroupList(`# 직접 추가한 모임\r\n\n${GROUP_URL}\r\nhttps://www.daangn.com/kr/group/ikrudivyickb/  # 잠실\n`);
    expect(urls).toEqual([GROUP_URL, 'https://www.daangn.com/kr/group/ikrudivyickb/']);
    expect(invalid).toEqual([]);
  });

  it("turns any link into the group's first page, where the meetups are", () => {
    const { urls } = parseGroupList([`${GROUP_URL}post/`, `${GROUP_URL}?utm_source=share#x`, 'https://daangn.com/kr/group/클라이밍-모임-b7nnwocr7gc5'].join('\n'));
    expect(urls).toEqual([GROUP_URL, GROUP_URL, GROUP_URL]);
  });

  it('points out lines that are not group links', () => {
    const lines = ['클라이밍 모임', 'https://www.daangn.com/kr/search/group/?q=x', 'https://www.daangn.com/kr/group/', 'https://example.com/kr/group/a-b7nnwocr7gc5/', 'https://www.daangn.com/kr/group/%E0-b7nnwocr7gc5/'];
    expect(parseGroupList(lines.join('\n'))).toEqual({ urls: [], invalid: lines });
  });

  it('has only group links in the real list', () => {
    expect(parseGroupList(readFileSync('scraper/daangn/groups.txt', 'utf8')).invalid).toEqual([]);
  });
});
