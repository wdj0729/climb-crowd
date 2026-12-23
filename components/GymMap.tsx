'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useRef } from 'react';
import { layoutPins, PIN_SIZE, type PinPlace } from '@/lib/pins';

export interface GymPoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
  total: number;
  /** Headcount of meetups without a set time, not part of the total. */
  untimed: number;
  /** Headcount of meetups before the user's time window, not part of the total. */
  early: number;
  /** Someone rents the gym that day. */
  rental: boolean;
  favorite: boolean;
}

const SEOUL: L.LatLngTuple = [37.5465, 126.99];

// The map is unmounted while another screen is open; this brings back the spot the user was looking at.
let lastViewport: { center: L.LatLng; zoom: number } | null = null;
/** The gym the map last moved to, so coming back doesn't move it there again. */
let lastShown: string | null = null;

function level(p: GymPoint, busyThreshold: number): 'busy' | 'some' | 'early' | 'none' {
  if (p.total > 0) return p.total >= busyThreshold ? 'busy' : 'some';
  return p.early > 0 && p.untimed === 0 ? 'early' : 'none';
}

// "0" would read as an empty gym; all we know is that no crew signed up.
function pinText(p: GymPoint): string {
  if (p.total > 0) return String(p.total);
  if (p.untimed > 0) return '?';
  return p.early > 0 ? String(p.early) : '–';
}

function pinTitle(p: GymPoint): string {
  const count =
    p.total > 0 ? `${p.total}명` : p.untimed > 0 ? `시간 미정 ${p.untimed}명` : p.early > 0 ? `이른 시간에만 ${p.early}명` : '정모 인원 없음';
  return `${p.name} ${count}${p.rental ? ' · 대관 있음' : ''}`;
}

function icon(p: GymPoint, busyThreshold: number, selected: boolean, place: PinPlace): L.DivIcon {
  const el = document.createElement('div');
  const pin = document.createElement('span');
  pin.className = 'gym-pin';
  pin.dataset.level = level(p, busyThreshold);
  pin.dataset.favorite = String(p.favorite);
  pin.dataset.selected = String(selected);
  pin.textContent = pinText(p);
  el.append(pin);
  if (p.rental) {
    const badge = document.createElement('span');
    badge.className = 'gym-badge';
    badge.textContent = '대관';
    el.append(badge);
  }
  if (place.label) {
    const label = document.createElement('span');
    label.className = 'gym-label';
    label.textContent = p.name;
    el.append(label);
  }
  return L.divIcon({
    html: el, className: '', iconSize: [PIN_SIZE, PIN_SIZE], iconAnchor: [PIN_SIZE / 2 - place.dx, PIN_SIZE / 2 - place.dy],
  });
}

export default function GymMap(props: {
  points: GymPoint[];
  busyThreshold: number;
  selectedId: string | null;
  onSelect(id: string): void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const onSelect = useRef(props.onSelect);
  useEffect(() => {
    onSelect.current = props.onSelect;
  });
  // Fit the map to the gyms once, when they first arrive; after that the user owns the viewport.
  const fitted = useRef(false);

  useEffect(() => {
    // Quarter zoom steps let the first view fill the screen with Seoul instead of half of Gyeonggi.
    const m = L.map(container.current!, { zoomControl: false, attributionControl: true, zoomSnap: 0.25 });
    if (lastViewport) m.setView(lastViewport.center, lastViewport.zoom);
    else m.setView(SEOUL, 11);
    fitted.current = lastViewport != null;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.on('moveend', () => {
      if (fitted.current) lastViewport = { center: m.getCenter(), zoom: m.getZoom() };
    });
    map.current = m;
    layer.current = L.layerGroup().addTo(m);
    return () => {
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const group = layer.current;
    if (!m || !group) return;
    if (!fitted.current && props.points.length) {
      fitted.current = true;
      const bounds = L.latLngBounds(props.points.map((p) => [p.lat, p.lon]));
      m.fitBounds(bounds, { padding: [24, 24], maxZoom: 14, animate: false });
    }

    const draw = () => {
      group.clearLayers();
      // Busiest on top so a crowded gym is never hidden under an empty neighbour.
      const sorted = [...props.points].sort((a, b) => a.total - b.total);
      const places = layoutPins(
        sorted.map((p) => {
          const { x, y } = m.project([p.lat, p.lon], m.getZoom());
          return { id: p.id, x, y, name: p.name, priority: (p.id === props.selectedId ? 1e6 : 0) + (p.favorite ? 1e4 : 0) + p.total };
        }),
      );
      for (const p of sorted) {
        const selected = p.id === props.selectedId;
        L.marker([p.lat, p.lon], {
          icon: icon(p, props.busyThreshold, selected, places.get(p.id)!),
          title: pinTitle(p),
          zIndexOffset: selected ? 10000 : p.total * 10,
        })
          .on('click', () => onSelect.current(p.id))
          .addTo(group);
      }
    };
    draw();
    m.on('zoomend', draw);

    const picked = props.points.find((p) => p.id === props.selectedId);
    if (picked && lastShown !== picked.id) {
      // The gym's panel covers the lower part of the map; keep the pin above it.
      m.panInside([picked.lat, picked.lon], { paddingTopLeft: [40, 80], paddingBottomRight: [40, m.getSize().y * 0.6 + 40] });
    }
    lastShown = props.selectedId;
    return () => {
      m.off('zoomend', draw);
    };
  }, [props.points, props.busyThreshold, props.selectedId]);

  return <div ref={container} className="h-full w-full overflow-hidden rounded-2xl border border-black/10 dark:border-white/15" />;
}
