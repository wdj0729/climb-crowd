import type { GymPoint } from '@/components/GymMap';
import { LEVEL_NAMES, type CrowdLevel } from '@/lib/crowd';
import { pinText } from '@/lib/pins';

export interface GymRow extends Pick<GymPoint, 'id' | 'name' | 'total' | 'level' | 'untimed' | 'favorite'> {
  /** When crews come, or why there is no headcount. */
  detail: string;
}

const BADGE_COLORS: Record<CrowdLevel, string> = {
  busy: 'bg-busy text-white', normal: 'bg-normal text-[#171717]', quiet: 'bg-quiet text-white', filling: 'bg-filling text-[#171717]',
  none: 'bg-black/10 dark:bg-white/15',
};

/** The gyms on the map as a list, so they can be compared by name. */
export function GymList(props: { title: string; rows: GymRow[]; onSelect(id: string): void }) {
  return (
    <section>
      <header className="mb-1 flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold">{props.title}</h2>
        {props.rows.length > 1 && <span className="shrink-0 text-xs opacity-60">인원 많은 순</span>}
      </header>
      <ul>
        {props.rows.map((r) => {
          const level = LEVEL_NAMES[r.level];
          return (
            <li key={r.id} className="border-t border-black/10 dark:border-white/15">
              <button
                type="button"
                onClick={() => props.onSelect(r.id)}
                aria-label={`${r.total > 0 ? `${r.total}명 ${level}, ` : ''}${r.name}, ${r.detail}${r.favorite ? ', 즐겨찾기' : ''}`}
                className="flex min-h-14 w-full items-center gap-3 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/10"
              >
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums ${BADGE_COLORS[r.level]}`}>
                  {pinText(r)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{`${r.favorite ? '★ ' : ''}${r.name}`}</span>
                  <span className="block truncate text-xs opacity-70">{r.detail}</span>
                </span>
                {level && <span className={`shrink-0 text-[13px] ${r.level === 'busy' ? 'font-bold text-accent' : ''}`}>{level}</span>}
                <span className="shrink-0 text-lg opacity-40">›</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
