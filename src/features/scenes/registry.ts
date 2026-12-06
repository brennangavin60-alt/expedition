// Scenes replace the map in the command centre for tabs where a map does not fit (chamber, cabinet table, party
// room, front pages, globe, council). Each scene module registers itself; the host shows the first that matches.
import type { ComponentType } from 'react';
import type { GameState } from '../../game/state';

export interface SceneProps {
  g: GameState;
  screenId: string;
  /** phone layout: the scene sits in a short box above the page and may simplify to a list */
  narrow: boolean;
}

export interface SceneDef {
  id: string;
  /** shown in the corner tag, e.g. "Dáil chamber" */
  label: (g: GameState) => string;
  /** higher wins when several match */
  priority?: number;
  match: (g: GameState, screenId: string) => boolean;
  component: ComponentType<SceneProps>;
}

const scenes: SceneDef[] = [];

export function registerScene(d: SceneDef) {
  const i = scenes.findIndex((s) => s.id === d.id);
  if (i >= 0) scenes.splice(i, 1);
  scenes.push(d);
}

export function sceneFor(g: GameState, screenId: string): SceneDef | null {
  let best: SceneDef | null = null;
  for (const s of scenes) {
    let ok = false;
    try {
      ok = s.match(g, screenId);
    } catch {
      ok = false;
    }
    if (ok && (!best || (s.priority ?? 0) > (best.priority ?? 0))) best = s;
  }
  return best;
}
