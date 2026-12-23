import { describe, expect, it } from 'vitest';
import { BRANDS, GYMS } from '@/lib/gyms/seed';
import { matchGym, normalize } from '@/lib/gyms/match';

const none = { placeText: null, placeLat: null, placeLon: null };
const match = (input: Partial<Parameters<typeof matchGym>[0]> & { title: string }, extra?: Record<string, string>) =>
  matchGym({ ...none, ...input }, GYMS, BRANDS, extra);

describe('gym seed data', () => {
  it('has unique ids', () => {
    expect(new Set(GYMS.map((g) => g.id)).size).toBe(GYMS.length);
  });

  it('cites a source for every gym', () => {
    expect(GYMS.every((g) => g.source.startsWith('http'))).toBe(true);
  });

  it('only contains gyms inside Seoul', () => {
    for (const g of GYMS) {
      expect(g.lat).toBeGreaterThan(37.4);
      expect(g.lat).toBeLessThan(37.72);
      expect(g.lon).toBeGreaterThan(126.76);
      expect(g.lon).toBeLessThan(127.19);
    }
  });

  it('points every branded gym at a known brand', () => {
    const ids = new Set(BRANDS.map((b) => b.id));
    expect(GYMS.filter((g) => g.brandId && !ids.has(g.brandId))).toEqual([]);
  });
});

describe('matchGym', () => {
  it('matches a spelled-out place text', () => {
    expect(match({ placeText: '클라이밍 파크 종로', title: '클팍 종로💜🧗🏻‍♀️' })).toBe('climbingpark-jongno');
  });

  it('matches branch-then-brand in a title', () => {
    expect(match({ title: '성수 더클라임 낮클' })).toBe('theclimb-seongsu');
    expect(match({ title: '종로 피커스 퇴근클' })).toBe('peakers-jongno');
  });

  it('matches brand nicknames', () => {
    expect(match({ title: '더클 강남 7시까지' })).toBe('theclimb-gangnam');
  });

  it('matches the gym nicknames crews use', () => {
    expect(match({ placeText: '구로숲', title: '구로숲 궈궈' })).toBe('seoulforest-guro');
    expect(match({ placeText: '구로', title: '설숲 구로 주말클' })).toBe('seoulforest-guro');
    expect(match({ placeText: '설숲 종로', title: '크리스마스벙' })).toBe('seoulforest-jongno');
    expect(match({ placeText: '서울숲클라이밍 영등숲', title: '토요일클밍' })).toBe('seoulforest-yeongdeungpo');
    expect(match({ title: '🚗 엉덩숲 원정' })).toBe('seoulforest-yeongdeungpo');
    expect(match({ placeText: '강손', title: '저녁벙' })).toBe('sonsangwon-gangnam');
    expect(match({ placeText: '-', title: '12/26(토) 왕십리 훅' })).toBe('hook-wangsimni');
    expect(match({ placeText: '염창 이년집', title: '2years / 정기모임' })).toBe('twoyears');
    expect(match({ placeText: '이태원', title: '옾더월 이태원 퇴근클' })).toBe('offthewall');
  });

  it('knows 알레 천호점 by its district too', () => {
    expect(match({ placeText: '알레클라이밍 강동', title: '낮클' })).toBe('alle-cheonho');
    expect(match({ placeText: '천호대로177길 39 지하 2층', title: '12.26 토 강동알레' })).toBe('alle-cheonho');
  });

  it('does not find a two-letter nickname inside other words in a title', () => {
    expect(match({ title: '건강손실 막는 운동' })).toBeNull();
  });

  it('matches a place tag by name and coordinates', () => {
    expect(match({ placeText: '피커스클라이밍신촌', title: '신촌해변', placeLat: 37.5565639285478, placeLon: 126.940328119434 })).toBe('peakers-sinchon');
  });

  it('matches by coordinates when the meetup mentions climbing', () => {
    const g = GYMS.find((x) => x.id === 'theclimb-mullae')!;
    expect(match({ placeText: '아무이름', title: '저녁 클밍', placeLat: g.lat + 0.0005, placeLon: g.lon })).toBe('theclimb-mullae');
    expect(match({ placeText: '아무이름', title: '볼더링 같이해요', placeLat: g.lat + 0.0005, placeLon: g.lon })).toBe('theclimb-mullae');
  });

  it('ignores a nearby place tag for a non-climbing meetup', () => {
    const g = GYMS.find((x) => x.id === 'theclimb-sillim')!;
    expect(match({ placeText: '원조민속순대타운', title: '신림하면 순대 먹부림', placeLat: g.lat + 0.0005, placeLon: g.lon })).toBeNull();
  });

  it('prefers a saved alias over coordinates', () => {
    const g = GYMS.find((x) => x.id === 'theclimb-mullae')!;
    expect(match({ placeText: '문래 클라이밍장', title: '클밍', placeLat: g.lat, placeLon: g.lon }, { [normalize('문래 클라이밍장')]: 'seoulforest-yeongdeungpo' }))
      .toBe('seoulforest-yeongdeungpo');
  });

  it('does not guess a branch for a multi-branch brand', () => {
    expect(match({ title: '더클 7시' })).toBeNull();
  });

  it('matches a single-branch brand by name alone', () => {
    expect(match({ title: '그루트 저녁벙' })).toBe('groot-seongsu');
  });

  it('does not take a climbing term or a clothing brand in a title for the gym of that name', () => {
    expect(match({ title: '레드포인트 도전하는 날' })).toBeNull();
    expect(match({ title: '블랙야크 100대 명산' })).toBeNull();
  });

  it('still matches those gyms by their full name, or by the short one as the place', () => {
    expect(match({ title: '레드포인트클라이밍 저녁벙' })).toBe('redpoint');
    expect(match({ placeText: '레드포인트', title: '저녁벙' })).toBe('redpoint');
    expect(match({ title: '야크돔 정모' })).toBe('blackyak-yakdome');
    expect(match({ title: '블랙야크 야크돔' })).toBe('blackyak-yakdome');
    expect(match({ placeText: '블랙야크', title: '저녁벙' })).toBe('blackyak-yakdome');
  });

  it('matches an unbranded gym by its name', () => {
    expect(match({ placeText: '버티고클라이밍짐', title: '정모' })).toBe('버티고클라이밍짐');
  });

  it('accepts the common 더클라이밍 misspelling', () => {
    expect(match({ placeText: '더클라이밍 문래점', title: '정모' })).toBe('theclimb-mullae');
  });

  it('matches an unbranded gym by its short name in the place text', () => {
    expect(match({ placeText: '노원 드림캐처', title: '정모' })).toBe('드림캐처클라이밍짐');
  });

  it('does not match short gym names inside titles', () => {
    expect(match({ title: '위클리 정모' })).toBeNull();
  });

  it('rejects non-climbing meetups', () => {
    expect(match({ placeText: '석촌 푸른하늘', title: '토요일 보드게임 모임 😇🤗🎲☄️' })).toBeNull();
    expect(match({ placeText: '공지', title: '할로윈 🎃 보드게임 나이트 👻' })).toBeNull();
  });

  it("does not take another city's branch for the Seoul gym", () => {
    expect(match({ placeText: '클라임투게더 수원점', title: '클스마스 담날 수원클투!!' })).toBeNull();
    expect(match({ title: '부산 그루트 저녁벙' })).toBeNull();
    expect(match({ placeText: '클라임투게더 삼성', title: '정모' })).toBe('클라임투게더-강남구');
  });

  it('still trusts a named Seoul branch next to a city name', () => {
    expect(match({ title: '클라이밍 대전 더클라임 문래' })).toBe('theclimb-mullae');
  });

  it('uses a saved keyword anywhere in the text', () => {
    const extra = { '*종숲': 'seoulforest-jongno', '*을담': 'damjang-euljiro' };
    expect(match({ title: '이브에 종숲..?🤔' }, extra)).toBe('seoulforest-jongno');
    expect(match({ placeText: '을담!', title: '낮클' }, extra)).toBe('damjang-euljiro');
    expect(match({ title: '저녁벙' }, extra)).toBeNull();
  });

  it('keeps whole-text aliases from matching part of a text', () => {
    expect(match({ title: '종숲 저녁벙' }, { 종숲: 'seoulforest-jongno' })).toBeNull();
  });

  it('prefers a spelled-out gym over a keyword, and the longer keyword over the shorter', () => {
    expect(match({ title: '종숲 말고 더클라임 문래' }, { '*종숲': 'seoulforest-jongno' })).toBe('theclimb-mullae');
    expect(match({ title: '신종숲 벙' }, { '*종숲': 'seoulforest-jongno', '*신종숲': 'peakers-sinchon' })).toBe('peakers-sinchon');
  });

  it('uses saved aliases', () => {
    expect(match({ placeText: '신촌해변암장', title: 'x' }, { [normalize('신촌해변암장')]: 'peakers-sinchon' })).toBe('peakers-sinchon');
  });
});
