import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { LensId } from './lenses';

export type DockMode = 'open' | 'wide' | 'closed';

interface MapUi {
  lens: LensId;
  /** set when the player picked the lens, so screens stop switching it until the next screen change */
  pinned: boolean;
  hover: { regionId?: string; cellId?: string; cellName?: string; markerId?: string; x: number; y: number } | null;
  selected: string | null;
  dock: DockMode;
  /** bumps to ask the camera to re-frame the whole country */
  reframe: number;
  /** id of the scene covering the map, if any; the camera dives into the capital while it shows */
  scene: string | null;
  setScene: (id: string | null) => void;
  /** election night: constituency id -> winning party id, filled in as seats declare */
  declared: Record<string, string> | null;
  setLens: (lens: LensId, pinned?: boolean) => void;
  setHover: (h: MapUi['hover']) => void;
  select: (id: string | null) => void;
  setDock: (d: DockMode) => void;
  frame: () => void;
  setDeclared: (d: Record<string, string> | null) => void;
}

export const useMapUi = create<MapUi>()(
  persist(
    (set) => ({
      lens: 'approval',
      pinned: false,
      hover: null,
      selected: null,
      dock: 'open',
      reframe: 0,
      declared: null,
      scene: null,
      setScene: (scene) => set({ scene }),
      setLens: (lens, pinned = false) => set({ lens, pinned }),
      setHover: (hover) => set({ hover }),
      select: (selected) => set({ selected }),
      setDock: (dock) => set({ dock }),
      frame: () => set((s) => ({ reframe: s.reframe + 1, selected: null })),
      setDeclared: (declared) => set({ declared }),
    }),
    { name: 'mandate.map', storage: createJSONStorage(() => localStorage), partialize: (s) => ({ dock: s.dock }) },
  ),
);
