import { useEffect, useState } from 'react';
import { useSettings } from '../../game/settings';
import { Button, Panel, Toggle, toast } from '../../ui/kit';
import { QUICK_STARTS, launchQuickStart, type QuickStart } from './quickstarts';
import { useShell } from './shell';

export function QuickStartScreen() {
  const setView = useShell((s) => s.setView);
  const { demo, set } = useSettings();
  const [ai, setAi] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    fetch('/api/health')
      .then((r) => r.json())
      .then((j) => live && setAi(Boolean(j.ai)))
      .catch(() => live && setAi(false));
    return () => {
      live = false;
    };
  }, []);

  const go = (id: QuickStart['id']) => {
    try {
      launchQuickStart(id);
    } catch (e) {
      console.error(e);
      toast('Could not build that quick-start.', 'error');
    }
  };

  return (
    <div className="page mt-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Quick-start</div>
          <h1>Jump straight to a moment</h1>
          <p className="sub">Each one builds a game to a fixed starting point with its text already written, so it works without an AI key. Once you are in, the game plays normally.</p>
        </div>
        <Button variant="secondary" icon="back" onClick={() => setView('title')}>
          Back
        </Button>
      </div>

      <div className="mt-qs-grid">
        {QUICK_STARTS.map((q, i) => (
          <button key={q.id} type="button" className="mt-qs" onClick={() => go(q.id)}>
            <span className="num faint">{String(i + 1).padStart(2, '0')}</span>
            <strong>{q.title}</strong>
            <span className="mt-qs-blurb">{q.blurb}</span>
            <span className="muted">{q.detail}</span>
            <span className="faint mt-qs-lands">Lands on: {q.lands}</span>
          </button>
        ))}
      </div>

      <Panel eyebrow="Reactions and reviews" title="Where the text comes from">
        <Toggle
          label="Use pre-written responses (demo mode)"
          checked={demo}
          onChange={(v) => set({ demo: v })}
          hint={
            ai === false
              ? 'The server has no AI key, so turn this on to get full written reviews, headlines and debate answers. Without it the game uses plainer offline text.'
              : 'On: no AI requests at all, every reaction comes from text written for Ireland 2008 to 2012. Off: the game asks the AI.'
          }
        />
        {ai === false && !demo && (
          <div className="row" style={{ marginTop: 10 }}>
            <Button size="sm" variant="primary" onClick={() => set({ demo: true })}>
              Turn on demo mode
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}
