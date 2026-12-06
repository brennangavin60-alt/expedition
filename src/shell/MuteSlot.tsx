import { useSettings } from '../game/settings';

/** Sound on/off in the HUD. */
export function MuteSlot() {
  const sound = useSettings((s) => s.sound);
  const set = useSettings((s) => s.set);
  return (
    <button type="button" className="hd-btn" aria-pressed={sound} aria-label={sound ? 'Sound on' : 'Sound off'} title={sound ? 'Sound on' : 'Sound off'} onClick={() => set({ sound: !sound })}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
        {sound ? <path d="M11 5.5c1 .8 1 4.2 0 5M12.8 4c2 1.6 2 6.4 0 8" fill="none" stroke="currentColor" strokeWidth="1.3" /> : <path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="1.3" />}
      </svg>
    </button>
  );
}
