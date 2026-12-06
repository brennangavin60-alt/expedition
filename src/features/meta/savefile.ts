import type { GameState } from '../../game/state';
import { SAVE_VERSION, migrateGame, useStore } from '../../game/store';
import { toast } from '../../ui/kit';
import { useShell } from './shell';

interface SaveFile {
  app: 'mandate';
  saveVersion: number;
  exportedAt: string;
  game: GameState;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function exportSave() {
  const g = useStore.getState().game;
  if (!g) return;
  const file: SaveFile = { app: 'mandate', saveVersion: SAVE_VERSION, exportedAt: new Date().toISOString(), game: g };
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mandate-${slug(g.country.name)}-${g.year}-${slug(g.player.name)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Save exported.', 'good');
}

/** Checks a parsed file looks like a Mandate save from this or an older version, and upgrades it. */
export function parseSave(text: string): { game?: GameState; error?: string } {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'That file is not valid JSON.' };
  }
  if (!raw || typeof raw !== 'object') return { error: 'That file is not a Mandate save.' };
  // a bare game state is accepted too, in case someone copied one out of local storage
  const game = raw.app === 'mandate' ? raw.game : (raw.game ?? raw);
  const version = typeof raw.saveVersion === 'number' ? raw.saveVersion : 1;
  if (version > SAVE_VERSION) return { error: `This save is from a newer version of Mandate (format ${version}). This copy reads up to ${SAVE_VERSION}.` };
  const need: (keyof GameState)[] = ['country', 'parties', 'playerPartyId', 'indicators', 'budget', 'year', 'phase', 'player', 'gov', 'career'];
  const missing = need.filter((k) => game?.[k] === undefined);
  if (!game || missing.length) return { error: `That file is missing game data (${missing.slice(0, 3).join(', ') || 'no game'}).` };
  if (!Array.isArray(game.parties) || !game.parties.length || typeof game.country?.name !== 'string') return { error: 'The game data in that file looks damaged.' };
  try {
    return { game: migrateGame(game as GameState, version) };
  } catch (e) {
    return { error: `Could not upgrade that save: ${(e as Error).message}` };
  }
}

/** Opens a file picker (created on demand so it survives the menu closing) and loads the chosen save. */
export function importSave() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.style.display = 'none';
  input.onchange = async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return;
    const { game, error } = parseSave(await f.text());
    if (!game) {
      toast(error ?? 'Could not read that save.', 'error');
      return;
    }
    useStore.getState().start(game);
    useShell.getState().setView('play');
    toast(`Loaded ${game.player.name}, ${game.country.name} ${game.year}.`, 'good');
  };
  document.body.appendChild(input);
  input.click();
}
