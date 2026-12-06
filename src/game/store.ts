import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { GameState } from './state';
import { ensureDefaults } from './systems';

/**
 * Save format version. Bump when the shape of GameState changes in a way ensureDefaults()
 * cannot fill in, and add a step to migrateSave().
 *  1: original release
 *  2: extensions (capital, cabinet, markets, causes, feature scratch space)
 *  3: meta (tutorial, daily challenge, achievements by id, memoir); feature state lives in sys.*
 *
 * Each step upgrades a game from version N-1 to N. Missing fields are filled by ensureDefaults()
 * (every system's init), so steps only need to rename or reshape data that already exists.
 */
export const SAVE_VERSION = 3;

const MIGRATIONS: Record<number, (g: GameState) => void> = {
  2: (g) => {
    g.counters ??= {};
    g.sys ??= {};
  },
  3: (g) => {
    g.tutorial ??= { done: true, step: 0 };
    // games started before the tutorial existed have already played their first turn
    if (g.history && g.history.length > 1) g.tutorial.done = true;
    if (g.legacy && typeof g.legacy !== 'object') g.legacy = undefined;
  },
};

/** Upgrades a game from any older save version, then fills in defaults. Never throws for a readable game. */
export function migrateGame(game: GameState, from = 1): GameState {
  for (let v = from + 1; v <= SAVE_VERSION; v++) {
    try {
      MIGRATIONS[v]?.(game);
    } catch (e) {
      console.warn(`[save] migration to v${v} failed`, e);
    }
  }
  return ensureDefaults(game);
}

export function migrateSave<T extends { game?: GameState | null }>(persisted: T, from = 1): T {
  if (persisted?.game) persisted.game = migrateGame(persisted.game, from);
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
      migrate: (persisted, version) => migrateSave(persisted as { game?: GameState | null; theme?: 'dark' | 'light' }, version),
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
