import { describe, expect, it } from 'vitest';
import { searchGyms } from '@/lib/gyms/search';
import { GYMS } from '@/lib/gyms/seed';

const first = (q: string) => searchGyms(GYMS, q)[0]?.id;

describe('searchGyms', () => {
  it.each([
    ['더클라임 강남', 'theclimb-gangnam'],
    ['강남 더클라임', 'theclimb-gangnam'],
    ['더클 강남', 'theclimb-gangnam'],
    ['더클강남', 'theclimb-gangnam'],
    ['서울숲 구로', 'seoulforest-guro'],
    ['종로 클팍', 'climbingpark-jongno'],
    ['종숲', 'seoulforest-jongno'],
    ['을담', 'damjang-euljiro'],
    ['강클팍', 'climbingpark-gangnam'],
    ['서볼 목동', 'seoulboulders-mokdong'],
  ])('finds %s', (query, id) => {
    expect(first(query)).toBe(id);
  });

  it('lists every branch for a brand nickname', () => {
    const ids = searchGyms(GYMS, '클팍').map((g) => g.id);
    expect(ids.length).toBeGreaterThan(1);
    expect(ids.every((id) => id.startsWith('climbingpark-'))).toBe(true);
  });

  it('puts name matches before address matches', () => {
    const ids = searchGyms(GYMS, '더클 강남').map((g) => g.id);
    expect(ids[0]).toBe('theclimb-gangnam');
    expect(ids).toContain('theclimb-yangjae'); // in 강남구
  });

  it('finds nothing for blanks and nonsense', () => {
    expect(searchGyms(GYMS, '  ')).toEqual([]);
    expect(searchGyms(GYMS, '없는암장이름')).toEqual([]);
  });
});
