import { useEffect, useState } from 'react';
import type { Difficulty } from '../../../shared/types';
import { useSettings, useUsage } from '../../game/settings';
import { useStore } from '../../game/store';
import { DIFFICULTY } from '../../game/systems';
import { Slot } from '../../ui/slots';
import { Button, Panel, Skeleton, Toggle, toast } from '../../ui/kit';
import { clearRuns, loadRuns } from './runs';
import { exportSave, importSave } from './savefile';
import { closePage, openPage } from './shell';
import { playSfx } from './sfx';
import { openShortcuts } from './Shortcuts';
import { supportsSpeech } from '../../ui/speech';

interface Health {
  ok: boolean;
  ai: boolean;
  stats: { calls: number; ok: number; failed: number; slow: number; cacheHits: number };
}

function useHealth() {
  const [h, setH] = useState<Health | null | 'down'>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((j) => live && setH(j as Health))
      .catch(() => live && setH('down'));
    return () => {
      live = false;
    };
  }, [n]);
  return { h, refresh: () => setN((x) => x + 1) };
}

export function SettingsScreen() {
  const s = useSettings();
  const game = useStore((x) => x.game);
  const { theme, setTheme, update } = useStore();
  const usage = useUsage();
  const { h, refresh } = useHealth();
  const [runs, setRuns] = useState(() => loadRuns().length);

  const setDifficulty = (d: Difficulty) => {
    s.set({ difficulty: d });
    if (game) update((g) => void (g.difficulty = d));
  };
  const current = game?.difficulty ?? s.difficulty;

  return (
    <div className="page mt-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Preferences</div>
          <h1>Settings</h1>
          <p className="sub">Saved in this browser. They apply to every game you start.</p>
        </div>
        <Button variant="secondary" icon="back" onClick={closePage}>
          Back
        </Button>
      </div>

      <div className="grid g-2 mt-settings">
        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Panel eyebrow="Look" title="Appearance">
            <div className="mt-seg" role="radiogroup" aria-label="Theme">
              {(['dark', 'light'] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={theme === t} className={theme === t ? 'is-on' : ''} onClick={() => setTheme(t)}>
                  {t === 'dark' ? 'Dark' : 'Light'}
                </button>
              ))}
            </div>
          </Panel>

          <Panel eyebrow={game ? 'Applies to this game and new games' : 'Default for new games'} title="Difficulty">
            <div className="col" style={{ gap: 8 }} role="radiogroup" aria-label="Difficulty">
              {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => {
                const p = DIFFICULTY[d];
                return (
                  <button key={d} type="button" role="radio" aria-checked={current === d} className={`mt-diff ${current === d ? 'is-on' : ''}`} onClick={() => setDifficulty(d)}>
                    <strong>{p.label}</strong>
                    <span className="muted">{p.blurb}</span>
                    <span className="faint num mt-diff-nums">
                      events ×{p.events} · economy's pull on approval ×{p.patience} · markets ×{p.market} · reviewers {p.judging}
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel eyebrow="Play" title="Input and feedback">
            <Toggle
              label="Voice input"
              checked={s.voice}
              onChange={(v) => s.set({ voice: v })}
              hint={supportsSpeech() ? 'Adds a microphone button to interviews, debates and speeches. Your browser turns speech into text; text stays the default.' : 'Your browser does not offer speech-to-text, so the microphone button will not appear.'}
            />
            <Toggle
              label="Sound effects"
              checked={s.sound}
              onChange={(v) => {
                s.set({ sound: v });
                if (v) setTimeout(() => playSfx('sign'), 50);
              }}
              hint="Quiet tones for signing a law, a vote result and the next year. Generated in the browser, no audio files."
            />
            <Toggle label="Keyboard shortcuts" checked={s.shortcuts} onChange={(v) => s.set({ shortcuts: v })} hint="Press ? in a game to see them." />
            <Toggle label="Fast mode" checked={s.fast} onChange={(v) => s.set({ fast: v })} hint="Cuts straight to scenes and plays votes quickly. Moving pictures also calm down when your system asks for reduced motion." />
            <div className="row wrap" style={{ marginTop: 10 }}>
              <Button size="sm" onClick={openShortcuts}>
                Show shortcuts
              </Button>
            </div>
          </Panel>

          <Panel eyebrow="First turn" title="Tutorial">
            <Toggle label="Guide me through my first government turn" checked={s.tutorial} onChange={(v) => s.set({ tutorial: v, tutorialDone: v ? false : s.tutorialDone })} hint="Short tips pinned to the screen. You can skip at any point." />
            {game && (
              <div className="row wrap" style={{ marginTop: 10 }}>
                <Button
                  size="sm"
                  onClick={() => {
                    s.set({ tutorial: true, tutorialDone: false });
                    update((g) => void (g.tutorial = { done: false, step: 0 }));
                    toast('The tutorial will pick up on the next government screen.');
                  }}
                >
                  Replay the tutorial in this game
                </Button>
              </div>
            )}
          </Panel>
        </div>

        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Panel eyebrow="Offline" title="Demo mode">
            <Toggle
              label="Demo mode"
              checked={s.demo}
              onChange={(v) => s.set({ demo: v })}
              hint="Answers every AI request from pre-written text, with no network. Written for Ireland, 2008 to 2012. Other countries fall back to the offline text, which is plainer."
            />
          </Panel>

          <Panel
            eyebrow="This session"
            title="AI usage"
            actions={
              <Button size="sm" variant="ghost" onClick={refresh}>
                Refresh
              </Button>
            }
          >
            <div className="mt-stats">
              <Stat k="AI calls" v={usage.calls} />
              <Stat k="Failures" v={usage.failures} tone={usage.failures ? 'neg' : undefined} />
              <Stat k="Fell back to offline text" v={usage.fallbacks} />
              <Stat k="Demo answers" v={usage.demo} />
              <Stat k="Slow calls (8s+)" v={usage.slow} />
            </div>
            {Object.keys(usage.byRoute).length > 0 && (
              <ul className="mt-routes">
                {Object.entries(usage.byRoute)
                  .sort((a, b) => b[1] - a[1])
                  .map(([r, n]) => (
                    <li key={r}>
                      <span className="num">{r}</span>
                      <span className="num faint">{n}</span>
                    </li>
                  ))}
              </ul>
            )}
            <div className="divider" />
            <div className="eyebrow">Server</div>
            {h === null && <Skeleton lines={2} />}
            {h === 'down' && <p className="muted">The game server did not answer. The game will use offline text.</p>}
            {h && h !== 'down' && (
              <div className="col" style={{ gap: 6 }}>
                <p className="muted">{h.ai ? 'An AI key is configured on the server. It is never sent to the browser.' : 'No AI key is configured on the server, so every AI feature uses offline text.'}</p>
                <div className="mt-stats">
                  <Stat k="Calls since restart" v={h.stats.calls} />
                  <Stat k="Succeeded" v={h.stats.ok} />
                  <Stat k="Failed" v={h.stats.failed} tone={h.stats.failed ? 'neg' : undefined} />
                  <Stat k="Slow" v={h.stats.slow} />
                  <Stat k="Cache hits" v={h.stats.cacheHits} />
                </div>
              </div>
            )}
          </Panel>

          <Panel eyebrow="Your data" title="Saves and past runs">
            <div className="col" style={{ gap: 8 }}>
              {game && (
                <div className="row wrap">
                  <Button size="sm" icon="download" onClick={exportSave}>
                    Export this save
                  </Button>
                  <Button size="sm" onClick={importSave}>
                    Import a save file
                  </Button>
                </div>
              )}
              {!game && (
                <div className="row wrap">
                  <Button size="sm" onClick={importSave}>
                    Import a save file
                  </Button>
                </div>
              )}
              <div className="row wrap">
                <Button size="sm" onClick={() => openPage('runs')}>
                  Past runs ({runs})
                </Button>
                {runs > 0 && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      clearRuns();
                      setRuns(0);
                    }}
                  >
                    Clear past runs
                  </Button>
                )}
              </div>
              <p className="faint toggle-hint">Saves are kept in this browser only. Export a file to move one to another device.</p>
            </div>
          </Panel>

          {game && <SettingsSlots />}
        </div>
      </div>
    </div>
  );
}

function SettingsSlots() {
  const game = useStore((x) => x.game);
  if (!game) return null;
  return <Slot name="settings" g={game} />;
}

function Stat({ k, v, tone }: { k: string; v: number; tone?: 'neg' }) {
  return (
    <div className="mt-stat">
      <span className="eyebrow">{k}</span>
      <span className={`num mt-stat-v ${tone ?? ''}`}>{v}</span>
    </div>
  );
}
