/** Thin wrapper over the browser's speech-to-text (Web Speech API). Nothing is sent to our server. */

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type Ctor = new () => RecognitionLike;

const ctor = (): Ctor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const supportsSpeech = () => ctor() !== null;

export interface Listener {
  stop: () => void;
}

/**
 * Starts listening. onText gets the running transcript for this session (interim text included),
 * onEnd fires when listening stops for any reason, with an error code if one occurred.
 */
export function listen(onText: (text: string, final: boolean) => void, onEnd: (error?: string) => void): Listener | null {
  const C = ctor();
  if (!C) return null;
  const r = new C();
  r.lang = navigator.language || 'en-GB';
  r.continuous = true;
  r.interimResults = true;
  let err: string | undefined;
  r.onresult = (e) => {
    let text = '';
    let final = true;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      if (!e.results[i].isFinal) final = false;
    }
    onText(text.trim(), final);
  };
  r.onerror = (e) => {
    err = e.error;
  };
  r.onend = () => onEnd(err);
  try {
    r.start();
  } catch {
    onEnd('start-failed');
    return null;
  }
  return { stop: () => r.stop() };
}
