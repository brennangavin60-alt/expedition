// Dev-only helpers for checking scenes in a browser: window.__qa.start('uk', 'head'), __qa.go('cabinet'), etc.
// Loaded from main.tsx only when import.meta.env.DEV, so none of this ships.
import { COUNTRIES } from '../data/countries';
import { buildLocalElection, concludeLocalElection } from '../game/career';
import { useSettings } from '../game/settings';
import type { GameState } from '../game/state';
import { getGame, update, useStore } from '../game/store';
import { newGame } from '../game/world';
import { useShell } from '../features/meta/shell';

const PLAYER = { name: 'Alex Morgan', gender: 'woman' as const, age: 44, background: 'economist' as const, regionId: '', beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } };

function start(countryId: string, as: 'head' | 'career' | 'found' = 'head', opts: { custom?: boolean } = {}) {
  const base = COUNTRIES.find((c) => c.id === countryId);
  if (!base) throw new Error(`no country ${countryId}; have ${COUNTRIES.map((c) => c.id).join(', ')}`);
  const country = opts.custom ? { ...base, custom: true, name: `Custom ${base.name}` } : base;
  const g = newGame({
    country,
    mode: as === 'head' ? 'quick' : 'career',
    player: { ...PLAYER, regionId: country.regions[0].id },
    path: as === 'found' ? 'found' : 'join',
    newParty: as === 'found' ? { name: 'New Start', short: 'NS', color: '#1fb5a8', logo: { shape: 'circle', glyph: 'N' } as never, manifesto: 'A fresh start.' } : undefined,
    seed: 4242,
  });
  g.tutorial = { done: true, step: 0 };
  useStore.getState().start(g);
  useShell.getState().setView('play');
  return g.id;
}

/** Win a council seat now (career games). */
function winCouncil() {
  update((s: GameState) => {
    const r = buildLocalElection(s);
    r.playerWonSeat = true;
    r.seats[s.playerPartyId] = Math.max(1, r.seats[s.playerPartyId] ?? 0);
    s.pendingElection = r;
  });
  concludeLocalElection();
}

/** Jump from councillor to a national seat, as a general election would. */
function electToParliament() {
  update((s: GameState) => {
    s.career.parliamentSeat = true as never;
    s.rung = 'backbencher';
  });
}

const go = (id: string) => useStore.getState().go(id);
const fast = (on: boolean) => useSettings.getState().set({ fast: on } as never);

(window as unknown as { __qa: unknown }).__qa = { start, go, winCouncil, electToParliament, fast, getGame, update, countries: () => COUNTRIES.map((c) => c.id) };
