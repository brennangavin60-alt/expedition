import { useState } from 'react';
import { useGame } from '../../game/store';
import { Button, Panel, Skeleton, toast } from '../../ui/kit';
import { generateMemoir } from './memoir';

/** The AI-written biography chapter on the legacy screen. Written on request: it is the longest call in the game. */
export function MemoirPanel() {
  const g = useGame();
  const [busy, setBusy] = useState(false);
  const text = g.memoir;
  const [title, ...paras] = (text ?? '').split(/\n\s*\n/);

  const write = async () => {
    setBusy(true);
    try {
      await generateMemoir();
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text ?? '');
      toast('Memoir copied.', 'good');
    } catch {
      toast('Could not copy. Select the text instead.', 'error');
    }
  };

  const download = () => {
    const blob = new Blob([text ?? ''], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${g.player.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-memoir.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <Panel
      eyebrow="Biography"
      title="Memoir"
      actions={
        text && !busy ? (
          <>
            <Button size="sm" variant="ghost" onClick={copy}>
              Copy
            </Button>
            <Button size="sm" variant="ghost" icon="download" onClick={download}>
              Save as text
            </Button>
            <Button size="sm" variant="ghost" onClick={write}>
              Rewrite
            </Button>
          </>
        ) : null
      }
    >
      {busy && (
        <div className="col" style={{ gap: 14 }} aria-live="polite">
          <p className="muted">The biographer is working from your record. This takes up to a minute.</p>
          <Skeleton lines={6} h={14} label="Writing the memoir" />
          <Skeleton lines={5} h={14} label="Writing the memoir" />
        </div>
      )}
      {!busy && !text && (
        <div className="col" style={{ gap: 10 }}>
          <p className="muted">A chapter of political biography about your career: third person, from the record, with the numbers as they were.</p>
          <div>
            <Button variant="primary" onClick={write}>
              Write my memoir chapter
            </Button>
          </div>
        </div>
      )}
      {!busy && text && (
        <article className="mt-memoir">
          <h4>{title}</h4>
          {paras.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </article>
      )}
    </Panel>
  );
}
