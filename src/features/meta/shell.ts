import { create } from 'zustand';
import { go as goScreen, getGame } from '../../game/store';

/**
 * Which top-level view is showing. 'play' is the game itself; every other view is shown without
 * the game shell (title, set-up, quick-start, and pages opened from the title screen).
 */
export type View = 'title' | 'setup' | 'quick' | 'daily' | 'settings' | 'about' | 'runs' | 'play';

const FLAG = 'mandate.session.playing';

interface Shell {
  view: View;
  /** in-game screen to return to from settings, about and the like */
  from: string;
  setView: (v: View) => void;
  setFrom: (s: string) => void;
}

export const useShell = create<Shell>()((set) => ({
  view: 'title',
  from: 'briefing',
  setView: (view) => {
    try {
      if (view === 'play') sessionStorage.setItem(FLAG, '1');
      if (view === 'title') sessionStorage.removeItem(FLAG);
    } catch {
      /* private mode */
    }
    set({ view });
  },
  setFrom: (from) => set({ from }),
}));

/** A refresh inside one tab goes straight back to the game; a fresh tab starts at the title. */
export const wasPlaying = () => {
  try {
    return sessionStorage.getItem(FLAG) === '1';
  } catch {
    return false;
  }
};

/** Opens one of the pages that work with or without a game. */
export function openPage(id: 'settings' | 'about' | 'runs') {
  const sh = useShell.getState();
  const g = getGame();
  if (sh.view === 'play' && g) {
    if (g.screen !== id) sh.setFrom(g.screen);
    goScreen(id);
  } else sh.setView(id);
}

/** Leaves a page opened with openPage. */
export function closePage() {
  const sh = useShell.getState();
  const g = getGame();
  if (sh.view === 'play' && g) goScreen(sh.from && !['settings', 'about', 'runs'].includes(sh.from) ? sh.from : g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career');
  else sh.setView('title');
}
