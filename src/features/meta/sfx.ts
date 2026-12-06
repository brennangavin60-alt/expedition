import { useSettings } from '../../game/settings';
import { useStore } from '../../game/store';

/**
 * Optional sound effects, generated in code: a few short sine and triangle tones, quiet, no audio
 * files. Off unless the player turns them on in Settings.
 */
export type Sfx = 'click' | 'sign' | 'vote' | 'next';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(c: AudioContext, freq: number, start: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

const PATTERNS: Record<Sfx, (c: AudioContext) => void> = {
  click: (c) => tone(c, 520, 0, 0.05, 0.03, 'triangle'),
  // a pen on paper: two low taps then a settled fifth
  sign: (c) => {
    tone(c, 196, 0, 0.09, 0.05, 'triangle');
    tone(c, 196, 0.11, 0.09, 0.05, 'triangle');
    tone(c, 294, 0.24, 0.35, 0.04);
  },
  // a gavel-like double thud
  vote: (c) => {
    tone(c, 110, 0, 0.12, 0.07, 'triangle');
    tone(c, 82, 0.16, 0.2, 0.07, 'triangle');
  },
  next: (c) => {
    tone(c, 392, 0, 0.12, 0.035);
    tone(c, 523, 0.1, 0.22, 0.035);
  },
};

export function playSfx(kind: Sfx) {
  if (!useSettings.getState().sound) return;
  const c = audio();
  if (c) PATTERNS[kind](c);
}

/** Watches the game for signing, votes and new years, so no screen needs to call playSfx itself. */
export function startSfxWatcher() {
  let prev = useStore.getState().game;
  return useStore.subscribe((s) => {
    const g = s.game;
    if (g && prev && g.id === prev.id) {
      if (g.gov.step === 'results' && prev.gov.step !== 'results') playSfx('sign');
      else if (g.year !== prev.year && g.phase === 'government') playSfx('next');
      else {
        const newCount = !prev.pendingElection && !!g.pendingElection;
        const newContest = g.timeline.length > prev.timeline.length && g.timeline[g.timeline.length - 1]?.kind === 'contest';
        if (newCount || newContest) playSfx('vote');
      }
    }
    prev = g;
  });
}
