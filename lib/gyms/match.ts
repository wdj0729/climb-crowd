import type { Brand, Gym } from './seed';

const MATCH_RADIUS_M = 150;

export function normalize(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/점$/u, '');
}

/**
 * Marks a saved alias that applies wherever it appears in the text (종숲 → 종숲 퇴근클), not only when it is
 * the whole text. normalize() strips the mark's character, so it can't clash with a whole-text alias.
 */
export const KEYWORD_MARK = '*';

interface Candidate {
  text: string;
  gymId: string;
  /** The text names no branch, so it also fits the same gym's branches outside Seoul. */
  anyBranch: boolean;
  /** Matches only as the whole text. */
  whole?: boolean;
}

// Cities outside Seoul that a branch may be named after (부산 그루트). 시흥 is left out: 금천구 has a 시흥동.
const OUTSIDE_SEOUL =
  '수원|인천|부천|성남|분당|판교|용인|수지|기흥|고양|일산|안양|평촌|안산|화성|동탄|평택|의정부|양주|남양주|구리|하남|미사|김포|파주|광명|군포|산본|의왕|오산|이천|부산|대구|대전|광주|울산|세종|춘천|원주|강릉|천안|아산|청주|전주|포항|창원|제주';
const STARTS_OUTSIDE = new RegExp(`^(${OUTSIDE_SEOUL})`);
const ENDS_OUTSIDE = new RegExp(`(${OUTSIDE_SEOUL})$`);

interface Index {
  /** Brand+branch combinations and gym names. */
  primary: Candidate[];
  /** Bare aliases of brands that have exactly one branch in Seoul, or one in all. */
  soloBrand: Candidate[];
  /** Short gym names, only trusted in the place field. */
  place: Candidate[];
}

const indexCache = new WeakMap<Gym[], Index>();

function buildIndex(gyms: Gym[], brands: Brand[]): Index {
  const brandById = new Map(brands.map((b) => [b.id, b]));
  // Most crews are from Seoul, so a brand's only Seoul branch keeps the bare name even with a branch in Gyeonggi.
  const isOnlyBranch = (g: Gym) => {
    const branches = gyms.filter((x) => x.brandId === g.brandId);
    const inSeoul = branches.filter((x) => x.inSeoul);
    const main = inSeoul.length ? inSeoul : branches;
    return main.length === 1 && main[0] === g;
  };

  const primary: Candidate[] = [];
  const soloBrand: Candidate[] = [];
  const place: Candidate[] = [];
  for (const g of gyms) {
    // A Gyeonggi gym's own city next to its name (수원 킨디) doesn't point to some other branch.
    const anyBranch = g.inSeoul && !g.branch && !g.name.endsWith('점');
    for (const alias of g.wholePlaceAliases) place.push({ text: normalize(alias), gymId: g.id, anyBranch: false, whole: true });
    for (const alias of g.placeAliases) place.push({ text: normalize(alias), gymId: g.id, anyBranch });
    const brand = g.brandId ? brandById.get(g.brandId) : undefined;
    const brandAliases = brand ? brand.aliases.map(normalize) : [];
    for (const alias of g.extraAliases) primary.push({ text: normalize(alias), gymId: g.id, anyBranch });
    for (const branch of g.branchAliases.map(normalize)) {
      for (const b of brandAliases) {
        primary.push({ text: b + branch, gymId: g.id, anyBranch: false }, { text: branch + b, gymId: g.id, anyBranch: false });
      }
    }
    if (brand && isOnlyBranch(g)) {
      for (const b of brandAliases) soloBrand.push({ text: b, gymId: g.id, anyBranch: g.inSeoul });
    }
  }
  const longestFirst = (a: Candidate, b: Candidate) => b.text.length - a.text.length;
  return {
    primary: primary.filter((c) => c.text).sort(longestFirst),
    soloBrand: soloBrand.sort(longestFirst),
    place: place.filter((c) => c.text).sort(longestFirst),
  };
}

function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

function nearestGym(lat: number, lon: number, gyms: Gym[]): string | null {
  let best: { id: string; d: number } | null = null;
  for (const g of gyms) {
    const d = distanceM(lat, lon, g.lat, g.lon);
    if (d <= MATCH_RADIUS_M && (!best || d < best.d)) best = { id: g.id, d };
  }
  return best?.id ?? null;
}

function mentions(text: string, c: Candidate): boolean {
  if (c.whole) return text === c.text;
  const at = text.indexOf(c.text);
  if (at < 0) return false;
  // 볼더클라이밍 is another gym, not 더클라이밍 (how some crews write 더클라임).
  if (c.text.startsWith('더') && text[at - 1] === '볼') return false;
  return !c.anyBranch || !(STARTS_OUTSIDE.test(text.slice(at + c.text.length)) || ENDS_OUTSIDE.test(text.slice(0, at)));
}

function findIn(texts: string[], candidates: Candidate[]): string | null {
  for (const t of texts) {
    // Candidates are sorted longest first, so the first hit is the most specific.
    const hit = candidates.find((c) => mentions(t, c));
    if (hit) return hit.gymId;
  }
  return null;
}

// Words that show a meetup is about climbing; a nearby place tag alone isn't enough (central Seoul is dense).
const CLIMBING_WORDS = /클라이밍|클밍|볼더|암장|암벽|클라임|climb|boulder/;

/** Gyms left out of the list that are within MATCH_RADIUS_M of a listed one, so the place tag alone would mix them up. */
const UNLISTED_NEIGHBOURS = ['볼더랜드'];

export function matchGym(
  input: { placeText: string | null; title: string; placeLat: number | null; placeLon: number | null },
  gyms: Gym[],
  brands: Brand[],
  extra: Record<string, string> = {},
): string | null {
  const texts = [input.placeText, input.title].filter((t): t is string => !!t).map(normalize);
  for (const t of texts) if (extra[t]) return extra[t];

  let index = indexCache.get(gyms);
  if (!index) {
    index = buildIndex(gyms, brands);
    indexCache.set(gyms, index);
  }
  const byText = findIn(texts, index.primary);
  if (byText) return byText;

  // After full gym names, so a keyword never overrides a meetup that spells out its gym.
  const keywords = Object.entries(extra)
    .filter(([alias]) => alias.startsWith(KEYWORD_MARK))
    .map(([alias, gymId]): Candidate => ({ text: alias.slice(KEYWORD_MARK.length), gymId, anyBranch: false }))
    .sort((a, b) => b.text.length - a.text.length);
  const byKeyword = findIn(texts, keywords);
  if (byKeyword) return byKeyword;

  if (input.placeLat != null && input.placeLon != null && texts.some((t) => CLIMBING_WORDS.test(t)) && !texts.some((t) => UNLISTED_NEIGHBOURS.some((n) => t.includes(n)))) {
    const near = nearestGym(input.placeLat, input.placeLon, gyms);
    if (near) return near;
  }
  const placeText = input.placeText ? [normalize(input.placeText)] : [];
  return findIn(texts, index.soloBrand) ?? findIn(placeText, index.place);
}
