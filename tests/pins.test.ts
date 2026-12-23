import { describe, expect, it } from 'vitest';
import { layoutPins, PIN_SIZE, type PinSpot } from '@/lib/pins';

const spot = (id: string, x: number, y: number, priority = 0): PinSpot => ({ id, x, y, name: '더클라임 강남점', priority });

describe('layoutPins', () => {
  it('leaves pins with enough room where they are, with their names', () => {
    const places = layoutPins([spot('a', 0, 0), spot('b', 300, 0)]);
    expect(places.get('a')).toEqual({ dx: 0, dy: 0, label: true });
    expect(places.get('b')).toEqual({ dx: 0, dy: 0, label: true });
  });

  it('separates pins that cover each other, even on the same spot', () => {
    const spots = [spot('a', 0, 0), spot('b', 0, 0), spot('c', 5, 3), spot('d', 20, 10)];
    const places = layoutPins(spots);
    const at = spots.map((s) => ({ x: s.x + places.get(s.id)!.dx, y: s.y + places.get(s.id)!.dy }));
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) expect(Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y)).toBeGreaterThan(PIN_SIZE);
    }
  });

  it('names the more important pin when there is room for one', () => {
    const places = layoutPins([spot('a', 0, 0), spot('b', 60, 0, 5)]);
    expect(places.get('b')!.label).toBe(true);
    expect(places.get('a')!.label).toBe(false);
  });
});
