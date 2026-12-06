import { Component, type ComponentType, type ReactNode } from 'react';
import type { GameState } from '../game/state';
import type { IconName } from './Icon';

/**
 * Extension points so feature modules (src/features/*) can add screens, navigation and
 * panels without editing the core screens. Register at module load from a feature's index.ts.
 */

export interface ScreenDef {
  id: string;
  component: ComponentType;
  /** take over the whole viewport (no shell) */
  fullscreen?: boolean;
  /** usable before a game exists (title, settings, methodology, past runs) */
  noGame?: boolean;
}

export interface NavDef {
  id: string;
  label: string | ((g: GameState) => string);
  icon: IconName;
  /** lower sorts first; core items use 10..90 */
  order: number;
  show: (g: GameState) => boolean;
  badge?: (g: GameState) => string | undefined;
}

export interface SlotDef {
  id: string;
  order: number;
  component: ComponentType;
  /** return false to hide */
  show?: (g: GameState) => boolean;
}

export type SlotName =
  /** results screen, full width, after the headline numbers (citizens, causes, markets…) */
  | 'results.main'
  /** results screen, right-hand column */
  | 'results.side'
  /** briefing screen, main column after events */
  | 'briefing.main'
  /** briefing screen, side column */
  | 'briefing.side'
  /** decisions screen: review step, before the sign button (whip, what-if…) */
  | 'decisions.review'
  /** decisions screen: drafting step, side column */
  | 'decisions.side'
  /** opposition screen extra panels */
  | 'opposition.main'
  /** popularity page extra panels */
  | 'popularity.main'
  /** game menu buttons */
  | 'menu'
  /** settings page sections */
  | 'settings';

const screens = new Map<string, ScreenDef>();
const nav = new Map<string, NavDef>();
const slots = new Map<SlotName, Map<string, SlotDef>>();

export function registerScreen(d: ScreenDef) {
  screens.set(d.id, d);
}
export function registerNav(d: NavDef) {
  nav.set(d.id, d);
}
export function registerSlot(name: SlotName, d: SlotDef) {
  if (!slots.has(name)) slots.set(name, new Map());
  slots.get(name)!.set(d.id, d);
}

export const getScreen = (id: string) => screens.get(id);
export const navItems = (g: GameState) => [...nav.values()].filter((n) => safeShow(n.show, g)).sort((a, b) => a.order - b.order);
export const slotItems = (name: SlotName, g: GameState) =>
  [...(slots.get(name)?.values() ?? [])].filter((s) => !s.show || safeShow(s.show, g)).sort((a, b) => a.order - b.order);

function safeShow(fn: (g: GameState) => boolean, g: GameState) {
  try {
    return fn(g);
  } catch (e) {
    console.warn('[slots]', e);
    return false;
  }
}

/** Renders every component registered for a slot. */
export function Slot({ name, g }: { name: SlotName; g: GameState }) {
  const items = slotItems(name, g);
  if (!items.length) return null;
  return (
    <>
      {items.map((s) => (
        <Guard key={s.id} id={s.id}>
          <s.component />
        </Guard>
      ))}
    </>
  );
}

/** A failing feature panel hides itself instead of taking the screen down. */
export class Guard extends Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn(`[panel ${this.props.id}]`, e);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
