import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { GameState } from './state';
import { ensureDefaults } from './systems';

/**
 * Save format version. Bump when the shape of GameState changes in a way ensureDefaults()
 * cannot fill in, and add a step to migrateSave().
 *  1: original release
 *  2: extensions (capital, cabinet, markets, causes, feature scratch space)
 */
export const SAVE_VERSION = 2;

export function migrateSave<T extends { game?: GameState | null }>(persisted: T): T {
  if (persisted?.game) ensureDefaults(persisted.game);
  return persisted;
}

interface Store {
  game: GameState | null;
  theme: 'dark' | 'light';
  /** in-memory only: which long-running AI call is in flight */
  busy: string | null;
  setTheme: (t: 'dark' | 'light') => void;
  start: (g: GameState) => void;
  /** Mutate a copy of the game and commit it. */
  update: (fn: (g: GameState) => void) => void;
  go: (screen: string) => void;
  setBusy: (b: string | null) => void;
  reset: () => void;
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      game: null,
      theme: 'dark',
      busy: null,
      setTheme: (theme) => set({ theme }),
      start: (game) => set({ game: ensureDefaults(game) }),
      update: (fn) => {
        const g = get().game;
        if (!g) return;
        const next = structuredClone(g);
        fn(next);
        set({ game: next });
      },
      go: (screen) => {
        const g = get().game;
        if (g) set({ game: { ...g, screen } });
        window.scrollTo({ top: 0 });
      },
      setBusy: (busy) => set({ busy }),
      reset: () => set({ game: null }),
    }),
    {
      name: 'mandate.save.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ game: s.game, theme: s.theme }),
      version: SAVE_VERSION,
      // every older save is upgraded by filling missing fields with defaults; nothing is dropped
      migrate: (persisted) => migrateSave(persisted as { game?: GameState | null; theme?: 'dark' | 'light' }),
      onRehydrateStorage: () => (s) => {
        if (s?.game) ensureDefaults(s.game);
      },
    },
  ),
);

export const useGame = () => useStore((s) => s.game) as GameState;
export const getGame = () => useStore.getState().game as GameState;
export const update = (fn: (g: GameState) => void) => useStore.getState().update(fn);
export const go = (screen: string) => useStore.getState().go(screen);
