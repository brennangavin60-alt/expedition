import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Difficulty } from '../../shared/types';

/** Player preferences, kept apart from the save so they survive starting a new game. */
interface Settings {
  /** answer every AI call from pre-written responses, with no network */
  demo: boolean;
  /** synthesised sound effects, off by default */
  sound: boolean;
  /** default difficulty for new games */
  difficulty: Difficulty;
  /** speech-to-text buttons in interviews, debates and speeches */
  voice: boolean;
  /** show the guided first turn in new games until it has been finished or skipped once */
  tutorial: boolean;
  tutorialDone: boolean;
  /** skip scene transitions and speed up vote animations */
  fast: boolean;
  /** keyboard shortcuts on or off */
  shortcuts: boolean;
  set: (patch: Partial<Omit<Settings, 'set'>>) => void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      demo: false,
      sound: false,
      difficulty: 'realistic',
      voice: true,
      tutorial: true,
      tutorialDone: false,
      shortcuts: true,
      fast: false,
      set: (patch) => set(patch),
    }),
    {
      name: 'mandate.settings.v1',
      version: 1,
      // v0 stored the old sound-on default; reset it once (a deliberate choice looks identical).
      migrate: (state, version) => (version < 1 ? { ...(state as object), sound: false } : state) as Settings,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ set: _s, ...rest }) => rest,
    },
  ),
);
export const getSettings = () => useSettings.getState();

/** AI usage this browser session; not persisted. */
interface Usage {
  calls: number;
  failures: number;
  fallbacks: number;
  demo: number;
  slow: number;
  /** path -> count */
  byRoute: Record<string, number>;
  bump: (k: 'calls' | 'failures' | 'fallbacks' | 'demo' | 'slow', path?: string) => void;
}
export const useUsage = create<Usage>()((set) => ({
  calls: 0,
  failures: 0,
  fallbacks: 0,
  demo: 0,
  slow: 0,
  byRoute: {},
  bump: (k, path) => set((s) => ({ [k]: s[k] + 1, ...(path && k === 'calls' ? { byRoute: { ...s.byRoute, [path]: (s.byRoute[path] ?? 0) + 1 } } : {}) })),
}));
