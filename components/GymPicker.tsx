'use client';

import { useState } from 'react';
import { searchGyms } from '@/lib/gyms/search';
import { GYMS, type Gym } from '@/lib/gyms/seed';

const MAX_RESULTS = 30;

// Brands the crew uses most, shown first and in this order.
const FEATURED_BRANDS = ['theclimb', 'seoulforest', 'sonsangwon', 'climbingpark', 'peakers'];

function rank(g: Gym): number {
  const i = g.brandId ? FEATURED_BRANDS.indexOf(g.brandId) : -1;
  return i < 0 ? FEATURED_BRANDS.length : i;
}

const ORDERED = [...GYMS].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko'));
const FEATURED = ORDERED.filter((g) => rank(g) < FEATURED_BRANDS.length);

export function GymPicker(props: { favorites: string[]; onToggle(gymId: string): void }) {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const results = searching
    ? searchGyms(ORDERED, query).slice(0, MAX_RESULTS)
    : [...ORDERED.filter((g) => props.favorites.includes(g.id) && rank(g) === FEATURED_BRANDS.length), ...FEATURED];
  return (
    <div className="space-y-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="암장 이름이나 동네 (예: 종로, 더클 강남)"
        className="w-full rounded-xl border border-black/15 bg-transparent px-3 py-2 dark:border-white/20"
      />
      {searching && results.length === 0 && (
        <p role="status" className="px-2 py-3 text-sm opacity-70">찾는 암장이 없어요. 지점이나 동네 이름으로 다시 찾아 보세요. 서울 암장만 있어요.</p>
      )}
      <ul className="space-y-1">
        {results.map((g) => {
          const on = props.favorites.includes(g.id);
          return (
            <li key={g.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => props.onToggle(g.id)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/10"
              >
                <span>
                  <span className="block text-sm">{g.name}</span>
                  <span className="block text-xs opacity-60">{g.address}</span>
                </span>
                <span aria-hidden className={on ? 'text-[#e4572e]' : 'opacity-30'}>★</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
