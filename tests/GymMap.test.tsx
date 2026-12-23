// @vitest-environment jsdom
import { render } from '@testing-library/react';
import L from 'leaflet';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GymMap, { type GymPoint } from '@/components/GymMap';

const point = (id: string, lat: number, lon: number, over: Partial<GymPoint> = {}): GymPoint => ({
  id, name: id, lat, lon, total: 0, level: 'none', untimed: 0, early: 0, rental: false, favorite: false, inSeoul: true, ...over,
});
const points = [point('a', 37.5, 126.9, { total: 57, level: 'busy', rental: true }), point('b', 37.55, 127.1, { early: 4 }), point('c', 37.6, 127, { untimed: 3 }), point('d', 37.52, 127.05, { total: 3, level: 'quiet' })];
const show = (selectedId: string | null) => render(<GymMap points={points} selectedId={selectedId} onSelect={() => {}} />);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GymMap', () => {
  it('tells busy, quiet, untimed and rented gyms apart, and counts no early meetups', () => {
    const { container } = show(null);
    const pin = (title: string) => container.querySelector(`[title="${title}"]`)!;
    expect(pin('a 57명 붐빔 · 대관 있음').querySelector('.gym-pin')).toHaveAttribute('data-level', 'busy');
    expect(pin('a 57명 붐빔 · 대관 있음').querySelector('.gym-badge')).toHaveTextContent('대관');
    expect(pin('d 3명 여유').querySelector('.gym-pin')).toHaveAttribute('data-level', 'quiet');
    expect(pin('b 이른 시간에만 4명').querySelector('.gym-pin')).toHaveAttribute('data-level', 'none');
    expect(pin('b 이른 시간에만 4명').querySelector('.gym-pin')).toHaveTextContent('–');
    expect(pin('c 시간 미정 3명').querySelector('.gym-pin')).toHaveTextContent('?');
  });

  it('comes back to the same spot after another screen, without moving to the selected gym again', () => {
    const maps: L.Map[] = [];
    const create = L.map;
    vi.spyOn(L, 'map').mockImplementation((el, options) => {
      const m = create(el as HTMLElement, options);
      maps.push(m);
      return m;
    });
    const pan = vi.spyOn(L.Map.prototype, 'panInside');
    const first = show('a');
    expect(pan).toHaveBeenCalledTimes(1);
    maps[0].setView([37.65, 127.05], 13, { animate: false });
    first.unmount();

    show('a');
    expect(maps[1].getZoom()).toBe(13);
    expect(maps[1].getCenter().lat).toBeCloseTo(37.65, 3);
    expect(pan).toHaveBeenCalledTimes(1);
  });

  it('moves to a gym from a shared link once its pin arrives', () => {
    const pan = vi.spyOn(L.Map.prototype, 'panInside');
    const { rerender } = render(<GymMap points={[]} selectedId="d" onSelect={() => {}} />);
    expect(pan).not.toHaveBeenCalled();
    rerender(<GymMap points={points} selectedId="d" onSelect={() => {}} />);
    expect(pan).toHaveBeenCalledTimes(1);
  });

  it('opens on Seoul and the favorites, not on every Gyeonggi gym', async () => {
    const fit = vi.spyOn(L.Map.prototype, 'fitBounds');
    const shown = async (pts: GymPoint[]) => {
      vi.resetModules(); // forget the spot the user was looking at
      const { default: FreshMap } = await import('@/components/GymMap');
      render(<FreshMap points={pts} selectedId={null} onSelect={() => {}} />);
      return fit.mock.lastCall![0] as L.LatLngBounds;
    };
    const suwon = point('suwon', 37.26, 127, { total: 9, inSeoul: false });
    const ilsan = point('ilsan', 37.68, 126.75, { total: 9, inSeoul: false });
    expect((await shown([...points, suwon, ilsan])).getSouth()).toBe(37.5);
    const withFavorite = await shown([...points, { ...suwon, favorite: true }, ilsan]);
    expect([withFavorite.getSouth(), withFavorite.getNorth()]).toEqual([37.26, 37.6]);
    expect((await shown([suwon, ilsan])).getSouth()).toBe(37.26);
  });
});
