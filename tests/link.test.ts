import { describe, expect, it } from 'vitest';
import { GYMS } from '@/lib/gyms/seed';
import { gymPath, readGymLink } from '@/lib/link';

describe('gym links', () => {
  it('carries the gym and the day, also for Korean ids', () => {
    for (const gymId of ['theclimb-gangnam', '드림캐처클라이밍짐']) {
      const path = gymPath(gymId, '2026-12-24');
      expect(path.startsWith('/?')).toBe(true);
      expect(readGymLink(path.slice(1))).toEqual({ gymId, day: '2026-12-24' });
    }
  });

  it('ignores a gym it does not know, and a day that is not a date', () => {
    expect(readGymLink('')).toBeNull();
    expect(readGymLink('?gym=nowhere&day=2026-12-24')).toBeNull();
    expect(readGymLink('?gym=theclimb-gangnam&day=tomorrow')).toEqual({ gymId: 'theclimb-gangnam', day: null });
  });
});

describe('Naver map links', () => {
  it('opens the gym itself when known, and searches for it otherwise', () => {
    const url = (id: string) => GYMS.find((g) => g.id === id)!.naverUrl;
    expect(url('theclimb-gangnam')).toMatch(/^https:\/\/map\.naver\.com\/p\/entry\/place\/\d+$/);
    expect(decodeURIComponent(url('redpoint'))).toBe('https://map.naver.com/p/search/레드포인트클라이밍 광진구');
  });
});
