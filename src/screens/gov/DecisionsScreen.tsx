import { useEffect, useState } from 'react';
import { SPEND_KEYS, SPEND_LABELS, TAX_KEYS, TAX_LABELS } from '../../../shared/types';
import { electionDue } from '../../game/flow';
import { coalitionPartners, finalDecisions, loadEvents, pendingDecisions, runPreflight, signIntoLaw } from '../../game/gov';
import { fmtMoney, majorityNeeded, partyById } from '../../game/selectors';
import { go, update, useGame } from '../../game/store';
import { fiscalPicture, pctToBn } from '../../engine/economy';
import { Button, Empty, Panel, Slider, Tag, WorkingSteps, toast } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { StepTrail, recurringPct } from './govParts';
import { Slot } from '../../ui/slots';

const EXAMPLES = [
  'Cut the top income tax rate to 35%, put 2bn into social housing and scrap the carbon tax.',
  'Introduce free childcare for under-fives, funded by a 1% levy on incomes over 100,000.',
  'Freeze public sector pay for two years and sell the state stake in the national airline.',
];

const TAX_RANGE: Record<string, [number, number]> = { income_tax: [15, 70], corporate_tax: [5, 45], vat: [0, 30] };

export function DecisionsScreen() {
  const g = useGame();
  const [working, setWorking] = useState<null | 'preflight' | 'sign'>(null);
  const t = g.country.titles;
  const events = g.events.filter((e) => e.year === g.year);
  const due = electionDue(g);

  useEffect(() => {
    if (g.gov.step === 'briefing') update((s) => void (s.gov.step = 'decide'));
    if (!events.length && g.gov.step !== 'results' && !due) void loadEvents();
  }, []);

  if (g.gov.step === 'results') {
    return (
      <div className="page">
        <Empty>
          This year's decisions are signed into law.{' '}
          <Button variant="primary" onClick={() => go('results')}>
            See the results
          </Button>
        </Empty>
      </div>
    );
  }
  if (due || g.gov.confidenceDue || g.gov.challengeDue) {
    return (
      <div className="page">
        <Empty>
          Something needs your attention before any new decisions.{' '}
          <Button variant="primary" onClick={() => go('briefing')}>
            Back to the briefing
          </Button>
        </Empty>
      </div>
    );
  }

  const review = g.gov.step === 'review' && g.gov.preflight;

  const prepare = async () => {
    if (!pendingDecisions(g).length && !g.draft.text.trim()) {
      toast('Nothing to sign yet. Write a decision, move a slider or respond to an event.');
      return;
    }
    setWorking('preflight');
    try {
      await runPreflight();
    } finally {
      setWorking(null);
    }
  };

  const sign = async () => {
    setWorking('sign');
    try {
      await signIntoLaw();
    } finally {
      setWorking(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{g.year} programme</div>
          <h1>{review ? 'Before you sign' : 'Decisions'}</h1>
          <p className="sub">
            {review
              ? 'Your advisers, the whips and your partners have seen the package. Check the vote before you put it to the house.'
              : `Say what you want to do in plain words, use the budget panel, or both. Everything is reviewed by the independent fiscal council against real precedents before it becomes law.`}
          </p>
        </div>
        <StepTrail step={g.gov.step} />
      </div>

      {working === 'preflight' && (
        <Panel>
          <WorkingSteps steps={['Department of Finance is costing the package', 'Social policy unit is checking who wins and loses', 'Whips are counting heads', 'Coalition partners are reading the small print']} />
        </Panel>
      )}
      {working === 'sign' && (
        <Panel>
          <WorkingSteps
            interval={3200}
            steps={['Signing into law', 'Fiscal council is reviewing each decision', 'Searching for historical precedents', 'Estimating effects and ranges', 'Running the economy forward a year', 'Newsrooms are writing tomorrow’s front pages']}
          />
        </Panel>
      )}

      {!working && review && <Review onBack={() => update((s) => void (s.gov.step = 'decide'))} onSign={sign} />}

      {!working && !review && (
        <div className="grid g-main">
          <div className="col" style={{ gap: 'var(--gap)' }}>
            {events.length > 0 && (
              <Panel eyebrow="Events this year" title="Your response">
                <div className="col" style={{ gap: 22 }}>
                  {events.map((e) => {
                    const r = g.draft.responses[e.id];
                    return (
                      <div key={e.id} className="col" style={{ gap: 8 }}>
                        <div className="row">
                          <Tag tone={e.severity === 'crisis' ? 'neg' : e.severity === 'major' ? 'accent' : 'neutral'}>{e.severity}</Tag>
                          <strong>{e.title}</strong>
                        </div>
                        <p className="muted gv-note">{e.description}</p>
                        <div className="gv-choices">
                          {e.choices.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={`choice ${r?.choiceId === c.id && !r?.text ? 'is-selected' : ''}`}
                              onClick={() => update((s) => void (s.draft.responses[e.id] = { choiceId: c.id }))}
                            >
                              <strong>{c.label}</strong>
                              <span className="muted">{c.detail}</span>
                            </button>
                          ))}
                        </div>
                        <input
                          className="input"
                          placeholder="Or write your own response…"
                          value={r?.text ?? ''}
                          onChange={(ev) => {
                            const text = ev.target.value;
                            update((s) => void (s.draft.responses[e.id] = text ? { text } : s.draft.responses[e.id]?.choiceId ? { choiceId: s.draft.responses[e.id].choiceId } : {}));
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </Panel>
            )}

            <Panel eyebrow="Free text" title="What do you want to do?">
              <div className="col" style={{ gap: 10 }}>
                <textarea
                  className="textarea gv-free"
                  rows={5}
                  value={g.draft.text}
                  placeholder={`e.g. ${EXAMPLES[g.year % EXAMPLES.length]}`}
                  onChange={(e) => {
                    const v = e.target.value;
                    update((s) => void (s.draft.text = v));
                  }}
                />
                <div className="row wrap faint gv-note">
                  Try:
                  {EXAMPLES.map((x) => (
                    <button key={x} type="button" className="gv-example" onClick={() => update((s) => void (s.draft.text = s.draft.text ? `${s.draft.text}\n${x}` : x))}>
                      {x.split(',')[0]}
                    </button>
                  ))}
                </div>
              </div>
            </Panel>

            <BudgetPanel />
          </div>

          <div className="col gv-sticky" style={{ gap: 'var(--gap)' }}>
            <Panel eyebrow="Queued for signing" title="The package">
              <Package />
              <div className="divider" />
              <Button variant="primary" size="lg" iconRight="chevron" onClick={prepare} style={{ width: '100%' }}>
                Send to cabinet
              </Button>
              <p className="faint gv-note" style={{ marginTop: 8 }}>
                Next: adviser comments, coalition demands and a vote count in {t.legislatureShort}. Nothing is final until you sign.
              </p>
            </Panel>
            <Slot name="decisions.side" g={g} />
          </div>
        </div>
      )}
    </div>
  );
}

function Package() {
  const g = useGame();
  const list = pendingDecisions(g);
  const text = g.draft.text.trim();
  if (!list.length && !text) return <Empty>Nothing queued. Write a decision or move a budget slider.</Empty>;
  return (
    <ol className="gv-package">
      {list.map((d, i) => (
        <li key={i}>
          <Tag>{d.source === 'budget' ? 'Budget' : 'Event'}</Tag>
          <span>{d.summary}</span>
        </li>
      ))}
      {text && (
        <li>
          <Tag tone="accent">Text</Tag>
          <span className="gv-pre">{text}</span>
        </li>
      )}
    </ol>
  );
}

function BudgetPanel() {
  const g = useGame();
  const base = g.lastBudget;
  const b = g.draft.budget;
  const rec = recurringPct(g);
  const before = fiscalPicture(g.country, base, g.indicators, rec);
  const after = fiscalPicture(g.country, b, g.indicators, rec);
  const diff = after.deficit - before.deficit;
  const changed = JSON.stringify(base) !== JSON.stringify(b);
  return (
    <Panel
      eyebrow="Budget panel"
      title="Taxes and spending"
      actions={
        changed ? (
          <Button size="sm" variant="ghost" icon="back" onClick={() => update((s) => void (s.draft.budget = structuredClone(s.lastBudget)))}>
            Reset
          </Button>
        ) : null
      }
    >
      <div className="gv-budget">
        <div className="col" style={{ gap: 14 }}>
          <div className="eyebrow">Headline tax rates</div>
          {TAX_KEYS.map((k) => (
            <Slider
              key={k}
              label={TAX_LABELS[k]}
              value={b.taxes[k]}
              baseline={base.taxes[k]}
              min={TAX_RANGE[k][0]}
              max={TAX_RANGE[k][1]}
              step={0.5}
              format={(v) => `${v.toFixed(1)}%`}
              onChange={(v) => update((s) => void (s.draft.budget.taxes[k] = v))}
            />
          ))}
        </div>
        <div className="col" style={{ gap: 14 }}>
          <div className="eyebrow">Spending, % of GDP</div>
          {SPEND_KEYS.map((k) => (
            <Slider
              key={k}
              label={SPEND_LABELS[k]}
              value={b.spending[k]}
              baseline={base.spending[k]}
              min={0}
              max={Math.max(12, Math.ceil(base.spending[k] * 1.6))}
              step={0.1}
              color="var(--party)"
              format={(v) => `${v.toFixed(1)}%`}
              hint={Math.abs(b.spending[k] - base.spending[k]) >= 0.05 ? `${b.spending[k] > base.spending[k] ? '+' : '−'}${fmtMoney(g, pctToBn(g.country, Math.abs(b.spending[k] - base.spending[k])))} a year` : undefined}
              onChange={(v) => update((s) => void (s.draft.budget.spending[k] = Math.round(v * 10) / 10))}
            />
          ))}
        </div>
      </div>
      <div className="gv-fiscal">
        <div>
          <div className="eyebrow">Deficit before</div>
          <div className="num">{before.deficit.toFixed(1)}%</div>
        </div>
        <Icon name="chevron" />
        <div>
          <div className="eyebrow">Deficit after (static)</div>
          <div className={`num ${diff > 0.05 ? 'neg' : diff < -0.05 ? 'pos' : ''}`}>{after.deficit.toFixed(1)}%</div>
        </div>
        <div className="grow faint gv-note">
          {Math.abs(diff) < 0.05
            ? 'No change to borrowing.'
            : `${diff > 0 ? 'Adds' : 'Saves'} about ${fmtMoney(g, pctToBn(g.country, Math.abs(diff)))} a year before growth effects. Revenue falls off at very high rates.`}
        </div>
      </div>
    </Panel>
  );
}

function Review({ onBack, onSign }: { onBack: () => void; onSign: () => void }) {
  const g = useGame();
  const pf = g.gov.preflight!;
  const t = g.country.titles;
  const need = majorityNeeded(g);
  const passes = pf.vote.yes >= need || pf.vote.yes > pf.vote.no;
  const total = pf.vote.yes + pf.vote.no + pf.vote.abstain || 1;
  const decisions = finalDecisions(g);
  const partners = coalitionPartners(g);
  const breached = pf.coalition.filter((c) => c.redLineBreached);
  return (
    <div className="grid g-main">
      <div className="col" style={{ gap: 'var(--gap)' }}>
        <Panel eyebrow={`${decisions.length} decision${decisions.length === 1 ? '' : 's'}`} title="What you are signing">
          <ol className="gv-package">
            {pf.decisions.map((d, i) => (
              <li key={i}>
                <span className="num faint">{String(i + 1).padStart(2, '0')}</span>
                <span className="grow">{d.summary}</span>
                {Math.abs(d.cost_bn) > 0.01 && (
                  <span className={`num ${d.cost_bn > 0 ? 'neg' : 'pos'}`}>
                    {d.cost_bn > 0 ? '−' : '+'}
                    {fmtMoney(g, Math.abs(d.cost_bn))}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </Panel>

        <Panel eyebrow="Private office" title="Your advisers">
          <div className="gv-transcript">
            <Advisor name={t.financeMinister} role="Finance" text={pf.advisors.finance} />
            <Advisor name="Social policy adviser" role="Distribution and services" text={pf.advisors.social} />
            <Advisor name="Chief whip" role="Party management" text={pf.advisors.party_whip} />
          </div>
        </Panel>

        {partners.length > 0 && (
          <Panel eyebrow="Coalition" title="Partner demands">
            <div className="col" style={{ gap: 12 }}>
              {partners.map(({ party, leader }) => {
                const c = pf.coalition.find((x) => x.partyId === party.id);
                return (
                  <div key={party.id} className={`gv-partner ${c?.redLineBreached ? 'is-neg' : ''}`}>
                    <div className="row">
                      <span className="gv-dot" style={{ background: party.color }} />
                      <strong>{party.name}</strong>
                      <span className="faint">{leader?.name}</span>
                      {c?.redLineBreached && <Tag tone="neg">Red line crossed</Tag>}
                    </div>
                    <p className="muted">{c?.demand || 'No specific demands this year.'}</p>
                  </div>
                );
              })}
              {breached.length > 0 && <p className="neg gv-note">Partners whose red lines are crossed will vote against and coalition stability will fall sharply.</p>}
            </div>
          </Panel>
        )}
        <Slot name="decisions.review" g={g} />
      </div>

      <div className="col gv-sticky" style={{ gap: 'var(--gap)' }}>
        <Panel eyebrow={`Estimated vote in ${t.legislatureShort}`} title={passes ? 'Likely to pass' : 'Likely to fall'}>
          <div className="gv-votebar" aria-label="Vote estimate">
            <i className="yes" style={{ width: `${(pf.vote.yes / total) * 100}%` }} />
            <i className="abs" style={{ width: `${(pf.vote.abstain / total) * 100}%` }} />
            <i className="no" style={{ width: `${(pf.vote.no / total) * 100}%` }} />
            <b style={{ left: `${(need / total) * 100}%` }} />
          </div>
          <div className="gv-vote" style={{ marginTop: 12 }}>
            <div>
              <div className="eyebrow">Yes</div>
              <div className="num gv-big pos">{pf.vote.yes}</div>
            </div>
            <div>
              <div className="eyebrow">No</div>
              <div className="num gv-big neg">{pf.vote.no}</div>
            </div>
            <div>
              <div className="eyebrow">Abstain</div>
              <div className="num gv-big faint">{pf.vote.abstain}</div>
            </div>
          </div>
          <p className="faint gv-note" style={{ margin: '8px 0 12px' }}>
            {need} needed for a majority.{pf.vote.rebels > 0 ? ` Whips expect ${pf.vote.rebels} of your own to rebel.` : ''}
          </p>
          <ul className="gv-byparty">
            {Object.entries(pf.vote.byParty).map(([id, st]) => {
              const p = partyById(g, id);
              return (
                <li key={id}>
                  <span className="gv-dot" style={{ background: p?.color ?? 'var(--text-3)' }} />
                  <span className="grow">{p?.name ?? id}</span>
                  <span className="num faint">{g.gov.seats[id] ?? 0}</span>
                  <span className={`gv-stance ${st}`}>{st}</span>
                </li>
              );
            })}
          </ul>
          <div className="divider" />
          <div className="col" style={{ gap: 8 }}>
            <Button variant="primary" size="lg" icon="edit" onClick={onSign} style={{ width: '100%' }}>
              Sign into law
            </Button>
            <Button variant="ghost" icon="back" onClick={onBack}>
              Back to the drafting table
            </Button>
          </div>
          {!passes && <p className="neg gv-note" style={{ marginTop: 8 }}>If the budget falls, last year's budget rolls over and the opposition will table a confidence motion.</p>}
        </Panel>
      </div>
    </div>
  );
}

function Advisor({ name, role, text }: { name: string; role: string; text: string }) {
  if (!text) return null;
  return (
    <div className="gv-line">
      <div className="gv-speaker">
        <strong>{name}</strong>
        <span>{role}</span>
      </div>
      <p>{text}</p>
    </div>
  );
}
