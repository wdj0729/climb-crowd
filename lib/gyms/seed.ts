import gyeonggiGyms from './gyeonggi-gyms.json';
import seoulGyms from './seoul-gyms.json';

export interface Brand {
  id: string;
  name: string;
  aliases: string[];
  /** Names that mean something else too (레드포인트 is a way to climb a route), so a title alone doesn't tell the gym. */
  ambiguousAliases?: string[];
}

export interface Gym {
  id: string;
  brandId: string | null;
  name: string;
  branch: string | null;
  branchAliases: string[];
  extraAliases: string[];
  /** Short names (e.g. 드림캐처) trusted only in a meetup's place field, not its title. */
  placeAliases: string[];
  /** Names that are everyday words (피크닉), trusted only when they are the whole place field. */
  wholePlaceAliases: string[];
  address: string;
  inSeoul: boolean;
  lat: number;
  lon: number;
  /** Where the address and coordinates were checked. */
  source: string;
  naverUrl: string;
}

export const BRANDS: Brand[] = [
  { id: 'theclimb', name: '더클라임', aliases: ['더클라임', '더클라이밍', '더클', 'theclimb'] },
  { id: 'climbingpark', name: '클라이밍파크', aliases: ['클라이밍파크', '클팍', 'climbingpark'] },
  { id: 'seoulforest', name: '서울숲클라이밍', aliases: ['서울숲클라이밍', '서울숲', '설숲'] },
  { id: 'peakers', name: '피커스', aliases: ['피커스클라이밍', '피커스', 'peakers'] },
  { id: 'sonsangwon', name: '손상원클라이밍짐', aliases: ['손상원클라이밍짐', '손상원클라이밍', '손상원'] },
  { id: 'alle', name: '알레클라이밍', aliases: ['알레클라이밍', '알레클라임', '알레'] },
  { id: 'monkeys', name: '몽키즈클라이밍', aliases: ['몽키즈클라이밍', '몽키즈'] },
  { id: 'damjang', name: '담장', aliases: ['담장클라이밍', '담장'] },
  { id: 'seoulboulders', name: '서울볼더스', aliases: ['서울볼더스'] },
  { id: 'onflick', name: '온플릭', aliases: ['온플릭클라이밍', '온플릭'] },
  { id: 'blackyak', name: '블랙야크', aliases: ['야크돔'], ambiguousAliases: ['블랙야크'] },
  { id: 'twoyears', name: '투이얼즈 클라임 하우스', aliases: ['투이얼즈클라임하우스', '투이얼즈'] },
  { id: 'stonz', name: '스톤즈', aliases: ['스톤즈클라이밍', '스톤즈'] },
  { id: 'redpoint', name: '레드포인트클라이밍', aliases: ['레드포인트클라이밍'], ambiguousAliases: ['레드포인트'] },
  { id: 'boulderlife', name: '볼더생활', aliases: ['볼더생활'] },
  { id: 'koala', name: '코알라', aliases: ['코알라클라이밍짐', '코알라클라이밍', '코알라'] },
  { id: 'groot', name: '그루트', aliases: ['그루트클라이밍', '그루트'] },
  { id: 'hook', name: '훅클라이밍', aliases: ['훅클라이밍', '훅클'] },
  { id: 'dotclimb', name: '닷클라임', aliases: ['닷클라이밍짐', '닷클라임', '닷클라이밍'] },
  { id: 'offthewall', name: '오프더월', aliases: ['오프더월클라이밍', '오프더월', '옾더월'] },
  { id: 'rocktree', name: '락트리클라이밍', aliases: ['락트리클라이밍', '락트리'] },
  { id: 'bouldermate', name: '볼더메이트', aliases: ['볼더메이트클라이밍', '볼더메이트'] },
  { id: 'gravity', name: '그래비티클라이밍', aliases: ['그래비티클라이밍', '그래비티', '글비'] },
  { id: 'cracker', name: '크래커클라이밍', aliases: ['크래커클라이밍', '크래커'] },
];

interface SeedRow {
  id: string;
  brandId: string | null;
  name: string;
  branch: string | null;
  address: string;
  lat: number;
  lon: number;
  source: string;
  naver: string | null;
}

/** The gym's own page on Naver map, or a search by name and 구 when the list has none. */
function naverUrl(g: SeedRow): string {
  return g.naver ?? `https://map.naver.com/p/search/${encodeURIComponent(`${g.name} ${g.address.split(' ')[1]}`)}`;
}

/** What crews call a gym besides its name. `branch` goes with the brand's names; `place` is trusted only in the place field,
 * and `wholePlace` only as all of it, in place of the gym's short name. */
const NICKNAMES: Record<string, { text?: string[]; branch?: string[]; place?: string[]; wholePlace?: string[] }> = {
  'seoulforest-guro': { text: ['구로숲'] },
  'seoulforest-yeongdeungpo': { text: ['영등숲', '엉덩숲'] },
  'sonsangwon-gangnam': { place: ['강손'] },
  'hook-wangsimni': { text: ['왕십리훅'] },
  twoyears: { text: ['이년집'] },
  'alle-cheonho': { branch: ['강동'] },
  'koala-kintex': { branch: ['일산'] },
  kindy: { text: ['킨디'] },
  'the-ledge': { text: ['더렛지'] },
  'gravity-yeongtong': { text: ['영글비'] },
  picnic: { wholePlace: ['피크닉', '수원 피크닉', '인계 피크닉', '인계동 피크닉'] },
  spicy: { wholePlace: ['스파이시', '산본 스파이시', '군포 스파이시'] },
};

const NAME_SUFFIX = /\s*(클라이밍\s*짐|클라이밍\s*센터|클라이밍)$/;
const MIN_SHORT_NAME = 3;

function shortName(g: SeedRow): string[] {
  if (g.brandId || NICKNAMES[g.id]?.wholePlace) return [];
  const short = g.name.replace(NAME_SUFFIX, '').trim();
  return short !== g.name && short.length >= MIN_SHORT_NAME ? [short] : [];
}

// Seoul: generated from holday.rocks (each gym's JSON-LD address and coordinates). Gyeonggi: a few gyms picked by hand.
export const GYMS: Gym[] = [...(seoulGyms as SeedRow[]), ...(gyeonggiGyms as SeedRow[])].map((g) => ({
  id: g.id,
  brandId: g.brandId,
  name: g.name,
  branch: g.branch,
  branchAliases: [...(g.branch ? [g.branch] : []), ...(NICKNAMES[g.id]?.branch ?? [])],
  extraAliases: [g.name, ...(NICKNAMES[g.id]?.text ?? [])],
  placeAliases: [...shortName(g), ...(NICKNAMES[g.id]?.place ?? [])],
  wholePlaceAliases: NICKNAMES[g.id]?.wholePlace ?? [],
  address: g.address,
  inSeoul: g.address.startsWith('서울'),
  lat: g.lat,
  lon: g.lon,
  source: g.source,
  naverUrl: naverUrl(g),
}));
