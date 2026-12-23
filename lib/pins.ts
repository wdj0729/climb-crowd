export interface PinSpot {
  id: string;
  /** Position on the map in pixels at the current zoom. */
  x: number;
  y: number;
  name: string;
  /** Pins with a higher priority get their name shown first. */
  priority: number;
}

export interface PinPlace {
  dx: number;
  dy: number;
  label: boolean;
}

export const PIN_SIZE = 34;
const MIN_DISTANCE = PIN_SIZE + 2;
const ROUNDS = 60;
const LABEL_HEIGHT = 15;
const LABEL_CHAR_WIDTH = 11;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * Nudges overlapping pins apart so each can be read and tapped, then shows names wherever there is room.
 * Zooming in spreads the pins, so the nudges shrink to nothing and more names appear.
 */
export function layoutPins(spots: PinSpot[]): Map<string, PinPlace> {
  const at = spots.map((s) => ({ x: s.x, y: s.y }));
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        let dx = at[j].x - at[i].x;
        let dy = at[j].y - at[i].y;
        let d = Math.hypot(dx, dy);
        if (d >= MIN_DISTANCE - 0.5) continue;
        if (d < 0.01) [dx, dy, d] = [1, 0, 1]; // same spot: split sideways
        const push = (MIN_DISTANCE - Math.hypot(at[j].x - at[i].x, at[j].y - at[i].y)) / 2;
        at[i].x -= (dx / d) * push;
        at[i].y -= (dy / d) * push;
        at[j].x += (dx / d) * push;
        at[j].y += (dy / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }

  const r = PIN_SIZE / 2;
  const pins: Box[] = at.map((p) => ({ left: p.x - r, right: p.x + r, top: p.y - r, bottom: p.y + r }));
  const labels: Box[] = [];
  const labelled = new Set<number>();
  const order = spots.map((_, i) => i).sort((a, b) => spots[b].priority - spots[a].priority);
  for (const i of order) {
    const half = (spots[i].name.length * LABEL_CHAR_WIDTH) / 2;
    const box = { left: at[i].x - half, right: at[i].x + half, top: at[i].y + r, bottom: at[i].y + r + LABEL_HEIGHT };
    if (labels.some((l) => overlaps(l, box)) || pins.some((p, j) => j !== i && overlaps(p, box))) continue;
    labels.push(box);
    labelled.add(i);
  }
  return new Map(spots.map((s, i) => [s.id, { dx: at[i].x - s.x, dy: at[i].y - s.y, label: labelled.has(i) }]));
}

/** "0" would read as an empty gym; all we know is that no crew signed up. */
export function pinText(p: { total: number; untimed: number }): string {
  if (p.total > 0) return String(p.total);
  return p.untimed > 0 ? '?' : '–';
}
