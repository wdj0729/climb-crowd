import { normalize } from './match';
import { BRANDS, type Gym } from './seed';

const brandAliases = new Map(BRANDS.map((b) => [b.id, b.aliases.map(normalize)]));

function namesOf(g: Gym): string[] {
  return [normalize(g.name), ...g.placeAliases.map(normalize), ...((g.brandId && brandAliases.get(g.brandId)) || [])];
}

/** Brand and branch glued together in both orders, the forms people shorten (종로+서울숲 → 종숲). */
function fullForms(g: Gym): string[] {
  const branch = g.branch ? normalize(g.branch) : '';
  const brands = (g.brandId && brandAliases.get(g.brandId)) || [];
  return branch ? brands.flatMap((b) => [b + branch, branch + b]) : namesOf(g);
}

/** Every letter of `short` appears in `full` in order, starting with its first letter. */
function abbreviates(short: string, full: string): boolean {
  if (short[0] !== full[0]) return false;
  let i = 0;
  for (const c of full) if (c === short[i]) i++;
  return i === short.length;
}

/**
 * Gyms for what someone types: words in any order (강남 더클라임), brand nicknames (더클 강남) and, when
 * nothing contains the words, abbreviations (종숲). Name matches come before address matches; otherwise the
 * given order is kept.
 */
export function searchGyms(gyms: Gym[], query: string): Gym[] {
  const words = query.split(/\s+/).map(normalize).filter(Boolean);
  if (!words.length) return [];
  const inName = (g: Gym) => {
    const names = namesOf(g);
    return words.every((w) => names.some((n) => n.includes(w)));
  };
  const byName = gyms.filter(inName);
  const byAddress = gyms.filter((g) => {
    const texts = [...namesOf(g), normalize(g.address)];
    return !byName.includes(g) && words.every((w) => texts.some((t) => t.includes(w)));
  });
  if (byName.length || byAddress.length) return [...byName, ...byAddress];
  const short = words.join('');
  return short.length < 2 ? [] : gyms.filter((g) => fullForms(g).some((f) => abbreviates(short, f)));
}
