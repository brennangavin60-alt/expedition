import { useMemo, useState } from 'react';
import { SPEND_KEYS, SPEND_LABELS } from '../../../shared/types';
import { fmtMoney } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { update } from '../../game/store';
import { Icon } from '../../ui/Icon';
import { Button, Panel, Tabs, Tag, WorkingSteps, toast } from '../../ui/kit';
import { costOffline } from './costing';
import { costManifesto, publishManifesto } from './manifesto';
import { CATEGORY_LABELS, MAX_PLEDGES, MIN_PLEDGES, interpretPledge, pledgeMenu, type PledgeDraft, type PledgeSize } from './pledges';
import type { CouncilReport } from './state';
import { pctToBn } from '../../engine/economy';

export interface ManifestoState {
  drafts: PledgeDraft[];
  report: CouncilReport | null;
  published: boolean;
}

type Group = 'tax' | 'spending' | 'targets' | 'own';

/** Signed annual cost as text: "+€2.8bn" costs money, "-€1.1bn" raises it. */
export function signedBn(g: GameState, pct: number) {
  if (Math.abs(pct) < 0.005) return 'No cost';
  return `${pct > 0 ? '+' : '-'}${fmtMoney(g, Math.abs(pctToBn(g.country, pct)))}`;
}

const VERDICT: Record<CouncilReport['verdict'], { tone: 'pos' | 'accent' | 'neg'; label: string }> = {
  adds_up: { tone: 'pos', label: 'Adds up' },
  tight: { tone: 'accent', label: 'Tight' },
  does_not_add_up: { tone: 'neg', label: 'Does not add up' },
};

export function ManifestoTab({ g, st, setSt }: { g: GameState; st: ManifestoState; setSt: (f: (s: ManifestoState) => ManifestoState) => void }) {
  const [group, setGroup] = useState<Group>('tax');
  const [busy, setBusy] = useState(false);
  const menu = useMemo(() => pledgeMenu(g), [g.budget, g.indicators, g.country]);
  const { drafts } = st;
  const base = useMemo(() => costOffline(g, drafts), [g, drafts]);
  const report = st.report ?? base;
  const chosen = new Set(drafts.map((d) => d.id));
  const full = drafts.length >= MAX_PLEDGES;

  const edit = (next: PledgeDraft[]) => setSt((s) => ({ ...s, drafts: next, report: null, published: false }));
  const add = (d: PledgeDraft) => !chosen.has(d.id) && !full && edit([...drafts, d]);
  const remove = (id: string) => edit(drafts.filter((d) => d.id !== id));

  const cost = async () => {
    setBusy(true);
    setTimeout(() => document.getElementById("el-costing")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 60);
    try {
      const r = await costManifesto(g, drafts);
      setSt((s) => ({ ...s, report: r }));
    } finally {
      setBusy(false);
    }
  };

  const publish = () => {
    update((s) => publishManifesto(s, drafts, report));
    setSt((s) => ({ ...s, published: true }));
    toast('Manifesto published. Every promise is now on the record.', 'good');
  };

  const old = g.gov.pledges;
  const oldKept = old.filter((p) => p.status === 'kept').length;
  const oldBroken = old.filter((p) => p.status === 'broken').length;

  return (
    <div className="grid g-main el-grid">
      <div className="col" style={{ gap: 'var(--gap)' }}>
        <Panel eyebrow="Promises" title="Choose your promises" actions={<span className="faint num">{drafts.length} of {MIN_PLEDGES} to {MAX_PLEDGES}</span>}>
          <Tabs<Group>
            size="sm"
            value={group}
            onChange={setGroup}
            tabs={[
              { id: 'tax', label: 'Tax' },
              { id: 'spending', label: 'Spending' },
              { id: 'targets', label: 'Targets' },
              { id: 'own', label: 'Write your own' },
            ]}
          />
          {group !== 'own' ? (
            <ul className="el-opts">
              {menu
                .filter((o) => o.group === group)
                .map((o) => {
                  const on = chosen.has(o.id);
                  return (
                    <li key={o.id} className={`el-opt ${on ? 'is-on' : ''}`}>
                      <span className="el-opt-text">{o.label}</span>
                      <span className={`num el-opt-cost ${o.draft.cost_pct > 0.005 ? 'neg' : o.draft.cost_pct < -0.005 ? 'pos' : 'faint'}`}>{o.group === 'targets' ? 'Outcome' : signedBn(g, o.draft.cost_pct)}</span>
                      <Button size="sm" variant={on ? 'ghost' : 'secondary'} disabled={on || full} onClick={() => add(o.draft)} aria-label={on ? 'Already in the manifesto' : `Add: ${o.label}`}>
                        {on ? 'Added' : 'Add'}
                      </Button>
                    </li>
                  );
                })}
            </ul>
          ) : (
            <OwnPledge g={g} disabled={full} onAdd={add} />
          )}
        </Panel>

        <Panel id="el-costing" eyebrow="Costing" title="Costed by the fiscal council" actions={report && st.report ? <Tag tone={st.report.offline ? 'neutral' : 'accent'}>{st.report.offline ? 'Budget model only' : 'Council estimate'}</Tag> : undefined}>
          {drafts.length === 0 ? (
            <p className="muted">Add at least {MIN_PLEDGES} promises and the council will cost them against current revenue.</p>
          ) : (
            <>
              <div className="el-table-wrap">
                <table className="el-table">
                  <thead>
                    <tr>
                      <th>Promise</th>
                      <th className="r">Net cost a year</th>
                      <th className="r">% of GDP</th>
                      <th>Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drafts.map((d, i) => {
                      const l = report.lines.find((x) => x.id === d.id) ?? base.lines[i];
                      return (
                        <tr key={d.id}>
                          <td>
                            <div>{d.text}</div>
                            {l.comment && <div className="faint el-comment">{l.comment}</div>}
                          </td>
                          <td className="r num">{signedBn(g, l.cost_pct)}</td>
                          <td className="r num">{l.cost_pct > 0 ? '+' : ''}{l.cost_pct.toFixed(2)}</td>
                          <td>
                            <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                              {l.flags.length ? l.flags.map((f) => <Tag key={f} tone="neg">{f}</Tag>) : <span className="faint">None</span>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Package</td>
                      <td className="r num">{signedBn(g, report.net_cost_pct)}</td>
                      <td className="r num">{report.net_cost_pct > 0 ? '+' : ''}{report.net_cost_pct.toFixed(2)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
              <GapBar g={g} report={report} />
              <div className={`el-verdict is-${VERDICT[report.verdict].tone}`}>
                <Tag tone={VERDICT[report.verdict].tone}>{VERDICT[report.verdict].label}</Tag>
                <p>{report.summary}</p>
              </div>
            </>
          )}
          {busy && <WorkingSteps steps={['Pricing each promise against the budget', 'Checking for double counting', 'Testing tax yields against behaviour', 'Writing the council verdict']} interval={3200} />}
        </Panel>
      </div>

      <div className="col" style={{ gap: 'var(--gap)' }}>
        <Panel eyebrow="Your manifesto" title={`${drafts.length} promise${drafts.length === 1 ? '' : 's'}`}>
          {drafts.length === 0 ? (
            <p className="muted">Nothing yet. Voters hold you to what you write here, and the tracker checks every line against the budget each year.</p>
          ) : (
            <ol className="el-list">
              {drafts.map((d) => (
                <li key={d.id}>
                  <span>{d.text}</span>
                  <button className="el-x" onClick={() => remove(d.id)} aria-label={`Remove: ${d.text}`}>
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <div className="col" style={{ gap: 8, marginTop: 12 }}>
            <Button variant="secondary" onClick={cost} loading={busy} disabled={drafts.length < 1 || busy}>
              Ask the fiscal council to cost it
            </Button>
            <Button variant="primary" onClick={publish} disabled={drafts.length < MIN_PLEDGES || busy || st.published}>
              {st.published ? 'Published' : 'Publish the manifesto'}
            </Button>
            {drafts.length < MIN_PLEDGES && drafts.length > 0 && <span className="faint">Add {MIN_PLEDGES - drafts.length} more to publish.</span>}
            {st.published && <span className="pos">On the record. You can still change the campaign and go to the count.</span>}
          </div>
        </Panel>
        {old.length > 0 && !st.published && (
          <Panel eyebrow="Your last manifesto" title={`${old.length} promises`}>
            <p className="muted">
              <span className="num">{oldKept}</span> kept, <span className="num">{oldBroken}</span> broken, <span className="num">{old.length - oldKept - oldBroken}</span> still open. Publishing a new manifesto files this record and starts a new one.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}

function OwnPledge({ g, disabled, onAdd }: { g: GameState; disabled: boolean; onAdd: (d: PledgeDraft) => void }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('reform');
  const [size, setSize] = useState<PledgeSize>('medium');
  const go = () => {
    const t = text.trim();
    if (t.length < 8) return;
    const i = interpretPledge(g, t, size, cat === 'reform' ? 'reform' : cat);
    onAdd({ id: `own-${Math.random().toString(36).slice(2, 7)}`, text: t, category: i.category, target: i.target, cost_pct: i.cost_pct, yieldGap: i.yieldGap });
    setText('');
  };
  return (
    <div className="col" style={{ gap: 10, marginTop: 12 }}>
      <label className="field">
        <span>The promise, in one line</span>
        <input className="input" value={text} maxLength={140} placeholder="Introduce a rent freeze for existing tenants" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
      </label>
      <div className="grid g-2">
        <label className="field">
          <span>Area</span>
          <select className="select" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="reform">Reform or other</option>
            <option value="tax">Tax</option>
            {SPEND_KEYS.map((k) => (
              <option key={k} value={k}>
                {SPEND_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Size</span>
          <select className="select" value={size} onChange={(e) => setSize(e.target.value as PledgeSize)}>
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
          </select>
        </label>
      </div>
      <span className="faint">Size sets the rough cost: small 0.15%, medium 0.4%, large 0.8% of GDP for spending areas. {CATEGORY_LABELS.reform}s without a number are marked vague.</span>
      <div>
        <Button variant="secondary" onClick={go} disabled={disabled || text.trim().length < 8}>
          Add promise
        </Button>
      </div>
    </div>
  );
}

/** Where borrowing would end up: today's deficit, the package on top, and the 3% reference line. */
function GapBar({ g, report }: { g: GameState; report: CouncilReport }) {
  const now = g.indicators.deficit;
  const net = report.net_cost_pct;
  const max = Math.max(8, Math.ceil(Math.max(now, now + net) + 1));
  const ceiling = Math.max(3, now);
  const pct = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  const over = now + net > ceiling + 0.15;
  return (
    <div className="el-gap" role="img" aria-label={`Deficit today ${now.toFixed(1)} percent of GDP. With the package ${report.implied_deficit.toFixed(1)} percent. Ceiling ${ceiling.toFixed(1)} percent.`}>
      <div className="spread el-gap-top">
        <span className="eyebrow">Budget balance, % of GDP</span>
        <span className="num">
          {balanceWord(now)} today, {balanceWord(report.implied_deficit)} with the package
        </span>
      </div>
      <div className="el-gap-track">
        <div className="el-gap-now" style={{ width: pct(Math.min(now, now + net)) }} />
        {net > 0 && <div className={`el-gap-add ${over ? 'is-over' : ''}`} style={{ left: pct(now), width: pct(net) }} />}
        {net < 0 && <div className="el-gap-save" style={{ left: pct(now + net), width: pct(-net) }} />}
        <div className="el-gap-ceiling" style={{ left: pct(ceiling) }} />
      </div>
      <div className="spread faint el-gap-foot">
        <span className="num">0</span>
        <span>
          Ceiling <span className="num">{ceiling.toFixed(1)}</span>
          {report.gap_bn > 0 && (
            <>
              {' '}
              · gap <span className="num neg">{fmtMoney(g, report.gap_bn)}</span> a year
            </>
          )}
        </span>
        <span className="num">{max}</span>
      </div>
    </div>
  );
}

const balanceWord = (v: number) => (v < 0 ? `surplus ${Math.abs(v).toFixed(1)}` : `deficit ${v.toFixed(1)}`);
