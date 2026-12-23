import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { daangnGroupUrl } from '@/scraper/daangn/parse';
import { parseGroupList } from '@/scraper/group-list';
import { somoimGroupUrl } from '@/scraper/somoim/parse';

const DAANGN = 'https://www.daangn.com/kr/group/%ED%81%B4%EB%9D%BC%EC%9D%B4%EB%B0%8D-%EB%AA%A8%EC%9E%84-b7nnwocr7gc5/';
const SOMOIM = 'https://www.somoim.co.kr/01bc91bf-acf3-46ff-a23d-f394c572d6341';

describe('group list', () => {
  it('reads one link per line, skipping notes and blank lines', () => {
    const { urls, invalid } = parseGroupList(`# 직접 추가한 모임\r\n\n${DAANGN}\r\nhttps://www.daangn.com/kr/group/ikrudivyickb/  # 잠실\n`, daangnGroupUrl);
    expect(urls).toEqual([DAANGN, 'https://www.daangn.com/kr/group/ikrudivyickb/']);
    expect(invalid).toEqual([]);
  });

  it("turns any Daangn link into the group's first page, where the meetups are", () => {
    const { urls } = parseGroupList([`${DAANGN}post/`, `${DAANGN}?utm_source=share#x`, 'https://daangn.com/kr/group/클라이밍-모임-b7nnwocr7gc5'].join('\n'), daangnGroupUrl);
    expect(urls).toEqual([DAANGN, DAANGN, DAANGN]);
  });

  it('drops the meetup part of a Somoim link', () => {
    const { urls } = parseGroupList([SOMOIM, `${SOMOIM}?e_d=20261225&e_t=1000`, `${SOMOIM.replace('www.', '')}/  # 무라사키`].join('\n'), somoimGroupUrl);
    expect(urls).toEqual([SOMOIM, SOMOIM, SOMOIM]);
  });

  it('points out lines that are not group links', () => {
    const daangn = ['클라이밍 모임', 'https://www.daangn.com/kr/search/group/?q=x', 'https://www.daangn.com/kr/group/', 'https://example.com/kr/group/a-b7nnwocr7gc5/', 'https://www.daangn.com/kr/group/%E0-b7nnwocr7gc5/'];
    expect(parseGroupList(daangn.join('\n'), daangnGroupUrl)).toEqual({ urls: [], invalid: daangn });
    const somoim = ['무라사키', 'https://www.somoim.co.kr/강남-클라이밍-모임', SOMOIM.replace('www.somoim.co.kr', 'example.com'), DAANGN];
    expect(parseGroupList(somoim.join('\n'), somoimGroupUrl)).toEqual({ urls: [], invalid: somoim });
  });

  it('has only group links in the real lists, each once', () => {
    for (const [source, toUrl] of [['daangn', daangnGroupUrl], ['somoim', somoimGroupUrl]] as const) {
      const { urls, invalid } = parseGroupList(readFileSync(`scraper/${source}/groups.txt`, 'utf8'), toUrl);
      expect(invalid).toEqual([]);
      expect(new Set(urls).size).toBe(urls.length);
    }
  });
});
