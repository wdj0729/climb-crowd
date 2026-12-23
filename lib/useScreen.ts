import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readGymLink } from './link';

type View = 'map' | 'settings';

/** What our history entries hold, next to Next.js's own fields. */
interface HistoryState {
  view?: View;
  /** The gym whose panel is open. */
  gym?: string;
}

const historyState = () => history.state as HistoryState | null;

// Next.js reloads the page on going back when its own fields are missing, so they are carried along.
const nextState = (change: HistoryState) => ({ ...history.state, ...change });

/** What is on the screen (map or settings, the open gym, the picked day), kept in step with the phone's back button. */
export function useScreen() {
  const [view, setView] = useState<View>('map');
  const [selectedGym, setSelectedGym] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    // The phone's back gesture/button pops our history entry; show whatever screen it belongs to.
    const onPop = (e: PopStateEvent) => {
      const state = e.state as HistoryState | null;
      setView(state?.view ?? 'map');
      setSelectedGym(state?.gym ?? null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const link = readGymLink(location.search);
    if (!link) return;
    // Drop the link so that reopening the app later doesn't jump back to this gym.
    // Next.js keeps its own fields in the state and reloads the page if they are missing.
    history.replaceState(history.state, '', location.pathname);
    // The address can only be read after hydration: the page is prerendered without it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedGym(link.gymId);
    setDay(link.day);
  }, []);

  // The list and a gym's details take turns in the same place, so each needs its own scroll position.
  const listScroll = useRef(0);
  const shownGym = useRef<string | null>(null);
  useLayoutEffect(() => {
    const switched = (shownGym.current === null) !== (selectedGym === null);
    shownGym.current = selectedGym;
    if (switched) window.scrollTo(0, selectedGym ? 0 : listScroll.current);
  }, [selectedGym]);

  function openSettings() {
    history.pushState(nextState({ view: 'settings', gym: selectedGym ?? undefined }), '');
    setView('settings');
  }

  function closeSettings() {
    if (historyState()?.view) history.back();
    else setView('map');
  }

  /** The first gym gets a history entry of its own, so that going back closes its panel. */
  function selectGym(id: string) {
    if (historyState()?.gym) history.replaceState(nextState({ gym: id }), '');
    else history.pushState(nextState({ gym: id }), '');
    if (!selectedGym) listScroll.current = window.scrollY;
    setSelectedGym(id);
  }

  function closeGym() {
    if (historyState()?.gym) history.back();
    else setSelectedGym(null); // opened from a shared link
  }

  return { view, openSettings, closeSettings, selectedGym, selectGym, closeGym, day, setDay };
}
