import { describe, expect, it } from 'vitest';
import { daangnSearchUrl, parseDaangnGroup, parseDaangnSearch, parseGroupSitemap, type DaangnRegion } from '@/scraper/daangn/parse';
import { SEOUL_DISTRICTS } from '@/scraper/daangn/districts';
import gyeonggiRegions from '@/scraper/daangn/gyeonggi-regions.json';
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
    expect(SEOUL_DISTRICTS).toHaveLength(25);
    expect(list).toHaveLength(25);
    expect(new Set(list.map((r) => r.name))).toEqual(new Set(SEOUL_DISTRICTS));
  });

  it('has known ids', () => {
    expect(list).toEqual(expect.arrayContaining([
      { name: '강남구', id: 381 }, { name: '서초구', id: 362 }, { name: '관악구', id: 340 }, { name: '강서구', id: 257 },
    ]));
  });
});

describe('Gyeonggi region ids', () => {
  const list = gyeonggiRegions as DaangnRegion[];

  it('covers every district of the cities from Ilsan down to Suwon', () => {
    expect(list.map((r) => r.name)).toEqual([
      '고양시-덕양구', '고양시-일산동구', '고양시-일산서구',
      '부천시-원미구', '부천시-소사구', '부천시-오정구',
      '안양시-만안구', '안양시-동안구',
      '군포시',
      '성남시-수정구', '성남시-중원구', '성남시-분당구',
      '용인시-처인구', '용인시-기흥구', '용인시-수지구',
      '수원시-장안구', '수원시-권선구', '수원시-팔달구', '수원시-영통구',
    ]);
  });

  it('has known ids', () => {
    expect(list).toEqual(expect.arrayContaining([
      { name: '고양시-일산동구', id: 1549 }, { name: '안양시-동안구', id: 1389 }, { name: '수원시-영통구', id: 1293 },
      { name: '수원시-권선구', id: 1270 }, { name: '용인시-수지구', id: 1688 },
    ]));
  });

  it('shares no id with another region', () => {
    const ids = [...(regions as DaangnRegion[]), ...list].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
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
