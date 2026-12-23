import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Db } from './db';
import { normalize } from './gyms/match';
import { GYMS } from './gyms/seed';
import { addAlias, rematchUnmatched } from './store';

export function isAdminKey(adminKey: string | undefined, key: string | undefined): boolean {
  if (!adminKey || !key) return false;
  const a = Buffer.from(adminKey);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const ADMIN_COOKIE = 'climb-crowd-admin';

/** Cookie value for a signed-in admin: derived from the key, so changing ADMIN_KEY signs everyone out. */
export function adminSession(adminKey: string): string {
  return createHmac('sha256', adminKey).update(ADMIN_COOKIE).digest('hex');
}

export function isAdminSession(adminKey: string | undefined, session: string | undefined): boolean {
  return !!adminKey && isAdminKey(adminSession(adminKey), session);
}

/** One letter would match far too many titles. */
const MIN_KEYWORD = 2;

/**
 * Links `alias` to a gym. `text` is the unmatched place or title it was made from: the same text makes a
 * whole-text alias, a shorter part of it makes a keyword.
 */
export async function addAliasWith(
  db: Db,
  adminKey: string | undefined,
  session: string | undefined,
  alias: string,
  gymId: string,
  text: string = alias,
): Promise<{ ok: boolean; rematched: number }> {
  const rejected = { ok: false, rematched: 0 };
  if (!isAdminSession(adminKey, session) || !GYMS.some((g) => g.id === gymId)) return rejected;
  const part = normalize(alias);
  const whole = normalize(text);
  if (!part || !whole.includes(part)) return rejected;
  const keyword = part !== whole;
  if (keyword && part.length < MIN_KEYWORD) return rejected;
  await addAlias(db, alias, gymId, keyword);
  return { ok: true, rematched: await rematchUnmatched(db) };
}
