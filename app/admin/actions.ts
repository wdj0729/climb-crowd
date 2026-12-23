'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE, addAliasWith, adminSession, isAdminKey } from '@/lib/admin';
import { neonDb } from '@/lib/db';

const SESSION_SECONDS = 30 * 24 * 60 * 60;

export async function signInAction(formData: FormData) {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey || !isAdminKey(adminKey, String(formData.get('key') ?? ''))) redirect('/admin?failed=1');
  (await cookies()).set(ADMIN_COOKIE, adminSession(adminKey), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/admin',
    maxAge: SESSION_SECONDS,
  });
  redirect('/admin');
}

export async function addAliasAction(formData: FormData) {
  const session = (await cookies()).get(ADMIN_COOKIE)?.value;
  const alias = String(formData.get('alias') ?? '');
  const text = String(formData.get('text') ?? '');
  const gymId = String(formData.get('gymId') ?? '');
  const result = await addAliasWith(neonDb(process.env.DATABASE_URL!), process.env.ADMIN_KEY, session, alias, gymId, text);
  if (!result.ok) redirect('/admin?rejected=1');
  redirect(`/admin?rematched=${result.rematched}`);
}
