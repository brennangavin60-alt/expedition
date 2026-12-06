import { createElement } from 'react';
import { useSettings } from '../../game/settings';
import { useStore } from '../../game/store';
import { Icon } from '../../ui/Icon';

/**
 * Sound effects, synthesised in code with WebAudio: no audio files. On by default, muted from
 * the HUD toggle or Settings. Volumes are deliberately low.
 */
export type Sfx = 'click' | 'sign' | 'vote' | 'next' | 'tick' | 'blip' | 'sting' | 'pen' | 'turn' | 'flash' | 'good' | 'bad';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// browsers keep the context suspended until a gesture, so resume on the first one
if (typeof window !== 'undefined') {
  const wake = () => {
    if (useSettings.getState().sound) audio();
  };
  window.addEventListener('pointerdown', wake, { once: true, capture: true });
  window.addEventListener('keydown', wake, { once: true, capture: true });
}

function tone(c: AudioContext, freq: number, start: number, dur: number, gain: number, type: OscillatorType = 'sine', glideTo?: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

/** A burst of band-passed noise: pen scratches and whooshes. */
function hiss(c: AudioContext, start: number, dur: number, gain: number, from: number, to = from, q = 1.2) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(from, c.currentTime + start);
  if (to !== from) f.frequency.exponentialRampToValueAtTime(to, c.currentTime + start + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + start + Math.min(0.02, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(c.currentTime + start);
  src.stop(c.currentTime + start + dur + 0.05);
}

const PATTERNS: Record<Sfx, (c: AudioContext) => void> = {
  click: (c) => tone(c, 520, 0, 0.05, 0.03, 'triangle'),
  tick: (c) => tone(c, 1500, 0, 0.025, 0.018, 'triangle', 900),
  blip: (c) => {
    tone(c, 1320, 0, 0.05, 0.028, 'square');
    tone(c, 1760, 0.07, 0.07, 0.024, 'square');
  },
  // a low swell with a fifth above it, for election night
  sting: (c) => {
    for (const [f, gain] of [[55, 0.09], [82.5, 0.06], [110, 0.05]] as const) {
      const o = c.createOscillator();
      const g = c.createGain();
      const lp = c.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.value = f;
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(180, c.currentTime);
      lp.frequency.exponentialRampToValueAtTime(900, c.currentTime + 0.9);
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(gain, c.currentTime + 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1.6);
      o.connect(lp).connect(g).connect(c.destination);
      o.start();
      o.stop(c.currentTime + 1.7);
    }
    tone(c, 41, 0.75, 0.8, 0.12);
  },
  // pen on paper: short filtered scratches, then a dot
  pen: (c) => {
    [0, 0.09, 0.2, 0.3, 0.43].forEach((t, i) => hiss(c, t, 0.07 + (i % 2) * 0.03, 0.05, 3800 + i * 300, 2600, 2.5));
    tone(c, 180, 0.6, 0.08, 0.04, 'triangle');
  },
  sign: (c) => PATTERNS.pen(c),
  turn: (c) => {
    hiss(c, 0, 0.5, 0.05, 300, 1800, 0.8);
    tone(c, 98, 0, 0.45, 0.06, 'sine', 70);
  },
  next: (c) => PATTERNS.turn(c),
  flash: (c) => {
    tone(c, 880, 0, 0.04, 0.008);
    tone(c, 660, 0.04, 0.05, 0.006);
  },
  good: (c) => {
    tone(c, 523, 0, 0.1, 0.03);
    tone(c, 784, 0.08, 0.2, 0.03);
  },
  bad: (c) => {
    tone(c, 330, 0, 0.12, 0.035, 'triangle');
    tone(c, 220, 0.1, 0.25, 0.035, 'triangle');
  },
  // a gavel-like double thud
  vote: (c) => {
    tone(c, 110, 0, 0.12, 0.07, 'triangle');
    tone(c, 82, 0.16, 0.2, 0.07, 'triangle');
  },
};

const lastAt: Partial<Record<Sfx, number>> = {};
const MIN_GAP: Partial<Record<Sfx, number>> = { tick: 70, blip: 1500, flash: 120 };

export function playSfx(kind: Sfx) {
  if (!useSettings.getState().sound) return;
  const now = performance.now();
  if (now - (lastAt[kind] ?? -1e9) < (MIN_GAP[kind] ?? 0)) return;
  lastAt[kind] = now;
  const c = audio();
  if (c) PATTERNS[kind](c);
}

/** Small speaker button for the HUD. */
export function MuteToggle({ className }: { className?: string }) {
  const on = useSettings((s) => s.sound);
  const label = on ? 'Sound on' : 'Sound off';
  return createElement(
    'button',
    {
      type: 'button',
      className: ['mute-toggle', className].filter(Boolean).join(' '),
      'aria-pressed': on,
      'aria-label': label,
      title: label,
      onClick: () => {
        useSettings.getState().set({ sound: !on });
        if (!on) setTimeout(() => playSfx('tick'), 30);
      },
    },
    createElement(Icon, { name: on ? 'volume' : 'mute', size: 18 }),
  );
}

/** Watches the game for signing, news, elections and new years, so no screen needs to call playSfx itself. */
export function startSfxWatcher() {
  let prev = useStore.getState().game;
  if (typeof document !== 'undefined') {
    document.addEventListener(
      'click',
      (e) => {
        if ((e.target as HTMLElement | null)?.closest?.('.btn:not(:disabled)')) playSfx('tick');
      },
      true,
    );
  }
  return useStore.subscribe((s) => {
    const g = s.game;
    if (g && prev && g.id === prev.id) {
      if (g.gov.step === 'results' && prev.gov.step !== 'results') playSfx('pen');
      else if (g.year !== prev.year && g.phase === 'government') playSfx('turn');
      else {
        const newCount = !prev.pendingElection && !!g.pendingElection;
        const newContest = g.timeline.length > prev.timeline.length && g.timeline[g.timeline.length - 1]?.kind === 'contest';
        if (newCount) playSfx('sting');
        else if (newContest) playSfx('vote');
        else if (g.news.length > prev.news.length) playSfx('blip');
      }
    }
    prev = g;
  });
}
