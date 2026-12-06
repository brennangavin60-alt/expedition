import { useEffect } from 'react';
import { create } from 'zustand';
import { beginNextYear } from '../../game/gov';
import { useSettings } from '../../game/settings';
import { getGame, go } from '../../game/store';
import { Button, Modal, toast } from '../../ui/kit';
import { signCurrentPackage } from '../parliament/actions';
import { useShell } from './shell';

const useHelp = create<{ open: boolean; set: (v: boolean) => void }>((set) => ({ open: false, set: (open) => set({ open }) }));
export const openShortcuts = () => useHelp.getState().set(true);

export const SHORTCUTS: { keys: string; does: string }[] = [
  { keys: 'B', does: 'Go to the briefing' },
  { keys: 'D', does: 'Go to decisions' },
  { keys: 'R', does: 'Go to the results of the last year' },
  { keys: 'P', does: 'Open the popularity page' },
  { keys: 'S, then S again', does: 'Sign the package into law (only while it is under review)' },
  { keys: 'N', does: 'Start the next year (from the results screen)' },
  { keys: '?', does: 'Show this list' },
  { keys: 'Esc', does: 'Close a window' },
];

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
};

let armedSign = 0;

/** Global key handler plus the help modal. Mount once. */
export function ShortcutsHost() {
  const { open, set } = useHelp();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      if (!useSettings.getState().shortcuts) return;
      if (e.key === '?') {
        e.preventDefault();
        useHelp.getState().set(!useHelp.getState().open);
        return;
      }
      const g = getGame();
      if (!g || useShell.getState().view !== 'play' || useHelp.getState().open) return;
      // another modal is open: leave the keys alone
      if (document.querySelector('.modal-backdrop')) return;
      const k = e.key.toLowerCase();
      const gov = g.phase === 'government';
      if (k === 'p') go('popularity');
      else if (gov && k === 'b') go('briefing');
      else if (gov && k === 'd') go('decisions');
      else if (gov && k === 'r' && g.gov.lastResults) go('results');
      else if (gov && k === 'n' && g.gov.step === 'results' && g.screen === 'results') beginNextYear();
      else if (gov && k === 's' && g.gov.step === 'review') {
        if (Date.now() - armedSign < 3000) {
          armedSign = 0;
          void signCurrentPackage();
        } else {
          armedSign = Date.now();
          toast('Press S again to sign this package into law.');
        }
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <Modal open={open} onClose={() => set(false)} title="Keyboard shortcuts" width={460} footer={<Button onClick={() => set(false)}>Close</Button>}>
      <ul className="mt-keys">
        {SHORTCUTS.map((s) => (
          <li key={s.keys}>
            <span className="mt-kbd">{s.keys}</span>
            <span>{s.does}</span>
          </li>
        ))}
      </ul>
      <p className="faint toggle-hint" style={{ marginTop: 12 }}>
        Shortcuts are ignored while you type in a text box. Turn them off in Settings.
      </p>
    </Modal>
  );
}
