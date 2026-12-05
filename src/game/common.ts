import { uid } from '../engine/rng';
import { tickLabel } from './selectors';
import type { GameState } from './state';

export function addNews(s: GameState, source: string, text: string, tone: 'good' | 'bad' | 'neutral' = 'neutral') {
  s.news.unshift({ id: uid('n'), t: s.t, label: tickLabel(s), source, text, tone });
  s.news = s.news.slice(0, 80);
}

/** Append a short fact to a character's memory; memories are capped so prompts stay small. */
export function remember(s: GameState, characterId: string, note: string) {
  const c = s.characters.find((x) => x.id === characterId);
  if (!c) return;
  c.memory.push(note);
  if (c.memory.length > 14) c.memory = c.memory.slice(-14);
}

export function rememberAll(s: GameState, roles: string[], note: string) {
  for (const c of s.characters) if (c.active && roles.includes(c.role)) remember(s, c.id, note);
}
