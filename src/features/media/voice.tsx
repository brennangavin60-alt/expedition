import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../../game/settings';
import { getGame } from '../../game/store';
import { Icon } from '../../ui/Icon';
import './media.css';

/** Optional speech-to-text using the browser's own recogniser. Text input stays the default. */

interface Recogniser {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecogniserEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
}
interface RecogniserEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
type RecogniserCtor = new () => Recogniser;

const ctor = (): RecogniserCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecogniserCtor; webkitSpeechRecognition?: RecogniserCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const voiceSupported = () => !!ctor();

const LANGS: Record<string, string> = { ireland: 'en-IE', uk: 'en-GB', usa: 'en-US', canada: 'en-CA', australia: 'en-AU' };
function langFor(): string {
  const id = getGame()?.country?.id?.replace(/-\d{4}$/, '') ?? '';
  return LANGS[id] ?? (typeof navigator !== 'undefined' && navigator.language?.startsWith('en') ? navigator.language : 'en-GB');
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type instead.',
  'service-not-allowed': 'Voice input is not allowed here. Type instead.',
  'audio-capture': 'No microphone found. Type instead.',
  network: 'Voice input needs a network connection. Type instead.',
};

export function useVoiceInput(onText: (chunk: string) => void) {
  const [on, setOn] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const rec = useRef<Recogniser | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const C = ctor();
    if (!C || rec.current) return;
    const r = new C();
    r.lang = langFor();
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const t = res[0].transcript;
        if (res.isFinal) {
          const clean = t.trim();
          if (clean) cb.current(clean);
        } else live += t;
      }
      setInterim(live.trim());
    };
    r.onerror = (e) => {
      const code = e.error ?? '';
      if (code !== 'no-speech' && code !== 'aborted') setError(ERRORS[code] ?? 'Voice input stopped. Type instead.');
    };
    r.onend = () => {
      rec.current = null;
      setOn(false);
      setInterim('');
    };
    setError('');
    try {
      r.start();
      rec.current = r;
      setOn(true);
    } catch {
      setError('Voice input could not start. Type instead.');
    }
  }, []);

  useEffect(() => () => rec.current?.abort(), []);
  return { on, interim, error, start, stop };
}

/** Mic button with a live transcript. Renders nothing when unsupported or switched off in settings. */
export function MicButton({ onText, disabled, label = 'Answer by voice' }: { onText: (chunk: string) => void; disabled?: boolean; label?: string }) {
  const enabled = useSettings((s) => s.voice);
  const { on, interim, error, start, stop } = useVoiceInput(onText);
  useEffect(() => {
    if (disabled && on) stop();
  }, [disabled, on, stop]);
  if (!enabled || !voiceSupported()) return null;
  return (
    <div className="md-mic">
      <button type="button" className={`btn btn-ghost btn-sm md-mic-btn ${on ? 'is-on' : ''}`} onClick={on ? stop : start} disabled={disabled && !on} aria-pressed={on} aria-label={on ? 'Stop recording' : label}>
        <Icon name="mic" size={15} />
        <span>{on ? 'Stop' : 'Speak'}</span>
      </button>
      {on && (
        <span className="md-rec" role="status">
          <i className="md-rec-dot" aria-hidden="true" />
          Recording
        </span>
      )}
      {on && (
        <p className="md-interim" aria-live="polite">
          {interim || <span className="faint">Say your answer. Your words appear in the box when you pause.</span>}
        </p>
      )}
      {error && (
        <p className="md-mic-err" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
