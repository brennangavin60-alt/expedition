import { create } from 'zustand';

/** One seat or person in a scene. Named characters carry charId; the rest are generated, stable per save. */
export interface Member {
  id: string;
  name: string;
  partyId: string;
  color: string;
  charId?: string;
  factionId?: string;
  factionName?: string;
  /** 0..100 */
  loyalty: number;
  isPlayer?: boolean;
  /** in a governing party */
  gov?: boolean;
  /** e.g. "Minister for Finance", "Backbencher" */
  role?: string;
  constituency?: string;
  regionId?: string;
  /** set on named rebels before a vote */
  rebel?: 'wavering' | 'against' | 'won' | 'removed' | 'loyal';
}

/** An extra button on a character card, supplied by the scene that opened it. */
export interface CardAction {
  label: string;
  run: () => void;
  primary?: boolean;
  disabled?: boolean;
  note?: string;
}

/** Hover tooltip, positioned in client pixels. */
export interface Tip {
  x: number;
  y: number;
  title: string;
  lines: string[];
  color?: string;
}

interface SceneUi {
  card: { member: Member; actions?: CardAction[] } | null;
  tip: Tip | null;
  openCard: (member: Member, actions?: CardAction[]) => void;
  closeCard: () => void;
  setTip: (t: Tip | null) => void;
  /** bumped when scene-only state (not in the save) changes which scene should show */
  rev: number;
  bump: () => void;
}

export const useSceneUi = create<SceneUi>()((set) => ({
  card: null,
  tip: null,
  openCard: (member, actions) => set({ card: { member, actions }, tip: null }),
  closeCard: () => set({ card: null }),
  setTip: (tip) => set({ tip }),
  rev: 0,
  bump: () => set((s) => ({ rev: s.rev + 1 })),
}));
