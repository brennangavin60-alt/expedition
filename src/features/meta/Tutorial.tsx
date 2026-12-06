import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { useSettings } from '../../game/settings';
import type { GameState } from '../../game/state';
import { go, update, useStore } from '../../game/store';
import { Button } from '../../ui/kit';
import { useShell } from './shell';

/** Where the player is in a government turn: 0 briefing, 1 drafting, 2 review, 3 results. */
function rankOf(g: GameState): number {
  if (g.screen === 'results') return 3;
  if (g.screen === 'decisions') return g.gov.step === 'review' ? 2 : 1;
  if (g.screen === 'briefing') return 0;
  return -1;
}

interface Step {
  rank: number;
  /** CSS selector of the element to point at; data-tour attributes first, existing classes as a fallback */
  target: string;
  title: string;
  text: string;
  /** a button that does the thing the step describes */
  action?: { label: string; run: () => void };
}

const STEPS: Step[] = [
  { rank: 0, target: '.main .page-head', title: 'Your briefing', text: 'Every year starts here: what happened, who is pushing you and what is coming. Read the events, then decide what to do about them.' },
  { rank: 0, target: '[data-tour="nav-decisions"]', title: 'Open Decisions', text: 'Decisions is where you act. Open it to write this year’s package.', action: { label: 'Open Decisions', run: () => go('decisions') } },
  { rank: 1, target: '[data-tour="decisions-text"]', title: 'Say it in plain words', text: 'Write what you want to do, for example “build 8,000 social homes a year”. The fiscal council turns it into costed decisions and finds real precedents for each one.' },
  { rank: 1, target: '.gv-budget', title: 'Or move a slider', text: 'Taxes and spending are set here. The marker shows last year’s level, and the deficit gap updates as you drag.' },
  { rank: 1, target: '[data-tour="send"]', title: 'Send it to cabinet', text: 'Nothing is law yet. Your advisers, coalition partners and the whips read the package first, and the vote is counted in seats.' },
  { rank: 2, target: '[data-tour="sign"]', title: 'Check the count, then sign', text: 'If the vote is short, go back and change the package, or persuade rebels. When you sign, the year runs forward and the results arrive.' },
  { rank: 3, target: '.gv-results-top', title: 'The results', text: 'These come from a seeded economic model plus estimates from real precedents, shown as ranges. They are not predictions of fate.' },
  { rank: 3, target: '.why-btn', title: 'Ask “Why?”', text: 'Click any indicator or the approval figure to see what caused the change: your decisions, the year’s events, and delayed effects from earlier years.' },
];

export function finishTutorial() {
  useSettings.getState().set({ tutorialDone: true });
  update((g) => void (g.tutorial = { done: true, step: STEPS.length }));
}

export function Tutorial() {
  const g = useStore((s) => s.game);
  const view = useShell((s) => s.view);
  const { tutorial, tutorialDone } = useSettings();
  const [rect, setRect] = useState<DOMRect | null>(null);

  const firstTurn = !!g && g.phase === 'government' && g.gov.yearsInPower === 0 && !g.history.some((h) => h.inPower && h.year >= g.country.startYear);
  const started = !!g && g.tutorial.step > 0;
  const live = !!g && view === 'play' && !g.tutorial.done && tutorial && !tutorialDone && g.phase === 'government' && (started || firstTurn);
  const rank = g ? rankOf(g) : -1;
  const idx = g?.tutorial.step ?? 0;

  // catch the step counter up when the player has moved on without pressing Next
  useEffect(() => {
    if (!live || !g) return;
    let next = idx;
    while (next < STEPS.length && STEPS[next].rank < rank) next++;
    if (next !== idx) update((s) => void (s.tutorial.step = next));
    if (next >= STEPS.length) finishTutorial();
  }, [live, rank, idx]);

  const step = live && idx < STEPS.length && STEPS[idx].rank === rank ? STEPS[idx] : null;

  useLayoutEffect(() => {
    if (!step) {
      setRect(null);
      return;
    }
    let scrolled = false;
    const measure = () => {
      const el = ([...document.querySelectorAll(step.target)] as HTMLElement[]).find((x) => x.offsetWidth > 0 && x.offsetHeight > 0) ?? null;
      if (!el) return setRect(null);
      if (!scrolled) {
        scrolled = true;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      setRect(el.getBoundingClientRect());
    };
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step?.target, idx]);

  if (!step) return null;
  const last = idx === STEPS.length - 1;
  const narrow = window.innerWidth < 640;
  const W = Math.min(340, window.innerWidth - 24);
  let style: CSSProperties;
  if (narrow || !rect) {
    style = narrow ? { left: 12, right: 12, bottom: 12 } : { left: '50%', top: 96, transform: 'translateX(-50%)', width: W };
  } else {
    const below = rect.bottom + 14 + 190 < window.innerHeight;
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - W - 12);
    style = { left, width: W, ...(below ? { top: rect.bottom + 14 } : { bottom: Math.max(12, window.innerHeight - rect.top + 14) }) };
  }

  return (
    <>
      {rect && <div className="mt-tour-ring" style={{ left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 }} aria-hidden />}
      <div className="mt-tour" style={style} role="dialog" aria-label="Tutorial" aria-live="polite">
        <div className="eyebrow">
          Tutorial · <span className="num">{idx + 1}</span> of <span className="num">{STEPS.length}</span>
        </div>
        <strong>{step.title}</strong>
        <p className="muted">{step.text}</p>
        <div className="row mt-tour-actions">
          <Button variant="ghost" size="sm" onClick={finishTutorial}>
            Skip tutorial
          </Button>
          <span className="grow" />
          {step.action ? (
            <Button variant="secondary" size="sm" onClick={step.action.run}>
              {step.action.label}
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => (last ? finishTutorial() : update((s) => void (s.tutorial.step = idx + 1)))}>
              {last ? 'Finish' : 'Next'}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
