import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Db } from './db';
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

export async function addAliasWith(
  db: Db,
  adminKey: string | undefined,
  session: string | undefined,
  alias: string,
  gymId: string,
): Promise<{ ok: boolean; rematched: number }> {
  if (!isAdminSession(adminKey, session) || !alias.trim() || !GYMS.some((g) => g.id === gymId)) return { ok: false, rematched: 0 };
  await addAlias(db, alias, gymId);
  return { ok: true, rematched: await rematchUnmatched(db) };
}
