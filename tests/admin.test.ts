import { describe, expect, it } from 'vitest';
import { addAliasWith, adminSession, isAdminSession } from '@/lib/admin';
import { getExtraAliases, syncGroupMeetups, upsertGroup } from '@/lib/store';
import { testDb } from './helpers/pglite';

async function seeded() {
  const db = await testDb();
  await upsertGroup(db, { source: 'somoim', externalId: 'g', name: 'G', url: 'u' });
  await syncGroupMeetups(db, 'somoim', 'g', [{
    source: 'somoim', externalId: 'm', groupExternalId: 'g', title: 'x', startsAt: new Date('2030-01-01T10:00:00Z'), participants: 3,
    capacity: null, placeText: '신촌해변암장', placeLat: null, placeLon: null, url: 'u', gymId: null,
  }], new Date('2026-10-23T00:00:00Z'));
  return db;
}

describe('addAliasWith', () => {
  it('rejects anything but a session, even the key itself, without touching the db', async () => {
    const db = await seeded();
    expect(await addAliasWith(db, 'secret', 'secret', '신촌해변암장', 'peakers-sinchon')).toEqual({ ok: false, rematched: 0 });
    expect(await getExtraAliases(db)).toEqual({});
  });

  it('rejects an unconfigured admin key', async () => {
    const db = await seeded();
    expect(await addAliasWith(db, undefined, '', '신촌해변암장', 'peakers-sinchon')).toEqual({ ok: false, rematched: 0 });
  });

  it('rejects an unknown gym', async () => {
    const db = await seeded();
    expect(await addAliasWith(db, 'secret', adminSession('secret'), '신촌해변암장', 'no-such-gym')).toEqual({ ok: false, rematched: 0 });
  });

  it('adds the alias and rematches', async () => {
    const db = await seeded();
    expect(await addAliasWith(db, 'secret', adminSession('secret'), '신촌해변암장', 'peakers-sinchon')).toEqual({ ok: true, rematched: 1 });
    expect(await getExtraAliases(db)).toEqual({ 신촌해변암장: 'peakers-sinchon' });
  });

  it('makes a keyword from a shorter part of the text', async () => {
    const db = await seeded();
    expect(await addAliasWith(db, 'secret', adminSession('secret'), '신촌해변', 'peakers-sinchon', '신촌해변암장')).toEqual({ ok: true, rematched: 1 });
    expect(await getExtraAliases(db)).toEqual({ '*신촌해변': 'peakers-sinchon' });
  });

  it('rejects a keyword that is too short or not in the text', async () => {
    const db = await seeded();
    for (const alias of ['신', '강남해변', '!!']) {
      expect(await addAliasWith(db, 'secret', adminSession('secret'), alias, 'peakers-sinchon', '신촌해변암장')).toEqual({ ok: false, rematched: 0 });
    }
    expect(await getExtraAliases(db)).toEqual({});
  });
});

describe('isAdminSession', () => {
  it('accepts only the session made from the current key', () => {
    expect(isAdminSession('secret', adminSession('secret'))).toBe(true);
    expect(isAdminSession('rotated', adminSession('secret'))).toBe(false);
    expect(isAdminSession('secret', undefined)).toBe(false);
    expect(isAdminSession(undefined, adminSession('secret'))).toBe(false);
  });
});
