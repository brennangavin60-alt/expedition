import type { Pledge } from '../../../shared/types';
import { fmtMoney } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { go, useGame } from '../../game/store';
import { Bar } from '../../ui/charts';
import { Button, Empty, Panel, Tag } from '../../ui/kit';
import { Compass } from './Compass.tsx';
import { signedBn } from './ManifestoTab';
import { readEl } from './state';

const STATUS: Record<Pledge['status'], { label: string; tone: 'pos' | 'neg' | 'accent' | 'neutral' }> = {
  kept: { label: 'Kept', tone: 'pos' },
  broken: { label: 'Broken', tone: 'neg' },
  in_progress: { label: 'In progress', tone: 'accent' },
  open: { label: 'Not started', tone: 'neutral' },
};

export const pledgeCounts = (list: Pledge[]) => ({
  kept: list.filter((p) => p.status === 'kept').length,
  broken: list.filter((p) => p.status === 'broken').length,
  active: list.filter((p) => p.status === 'open' || p.status === 'in_progress').length,
});

export function PledgeRow({ g, p }: { g: GameState; p: Pledge }) {
  const st = STATUS[p.status];
  const by = p.target?.by;
  return (
    <li className="el-pledge">
      <div className="spread" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="col" style={{ gap: 3, minWidth: 0 }}>
          <span>{p.text}</span>
          <span className="faint el-pledge-note">
            {p.note ?? 'Checked each year against the budget and your decisions.'}
            {by ? ` Due by ${by}.` : ''}
            {p.cost_pct !== undefined && Math.abs(p.cost_pct) >= 0.005 ? ` Costed at ${signedBn(g, p.cost_pct)} a year.` : ''}
          </span>
        </div>
        <Tag tone={st.tone}>{st.label}</Tag>
      </div>
      {(p.status === 'in_progress' || p.status === 'open') && <Bar value={(p.progress ?? 0) * 100} max={100} color="var(--accent)" height={4} />}
      {p.flags && p.flags.length > 0 && (
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          {p.flags.map((f) => (
            <Tag key={f} tone="neg">{f}</Tag>
          ))}
        </div>
      )}
    </li>
  );
}

export function PromisesScreen() {
  const g = useGame();
  const sys = readEl(g);
  const list = g.gov.pledges;
  const c = pledgeCounts(list);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="eyebrow">Record</span>
          <h1>Promises and record</h1>
          <p className="sub">What you promised, whether you did it, and whether your decisions match what you say you believe. Opponents and the press read from this page.</p>
        </div>
        {(g.phase === 'career' || g.phase === 'opposition') && g.gov.nextElectionYear - g.year <= 2 && <Button variant="primary" onClick={() => go('campaign')}>Open the campaign</Button>}
      </div>

      <div className="grid g-main el-grid">
        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Panel
            eyebrow={g.manifestoYear ? `Manifesto for ${g.manifestoYear}` : 'Promises'}
            title={list.length ? `${c.kept} kept, ${c.broken} broken, ${c.active} open` : 'No promises on the record'}
            actions={list.length ? <span className="faint num">{list.length} in all</span> : undefined}
          >
            {list.length === 0 ? (
              <Empty>You have not made any election promises yet. Write a manifesto when the next election is called and every pledge is tracked here.</Empty>
            ) : (
              <ul className="el-pledges">
                {list.map((p) => (
                  <PledgeRow key={p.id} g={g} p={p} />
                ))}
              </ul>
            )}
          </Panel>
          {sys.council && list.length > 0 && (
            <Panel eyebrow="Fiscal council" title={sys.council.verdict === 'adds_up' ? 'The package added up' : sys.council.verdict === 'tight' ? 'The package was tight' : 'The package did not add up'}>
              <p className="muted">{sys.council.summary}</p>
              <p className="faint num">Net cost {signedBn(g, sys.council.net_cost_pct)} a year. {sys.council.gap_bn > 0 ? `Gap ${fmtMoney(g, sys.council.gap_bn)}.` : ''}</p>
            </Panel>
          )}
          {sys.archive
            .slice()
            .reverse()
            .map((a) => (
              <Panel key={a.year} eyebrow={`Earlier manifesto, ${a.year}`} title={`${a.pledges.filter((p) => p.status === 'kept').length} of ${a.pledges.length} kept`}>
                <ul className="el-pledges">
                  {a.pledges.map((p) => (
                    <PledgeRow key={p.id} g={g} p={p} />
                  ))}
                </ul>
              </Panel>
            ))}
        </div>
        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Panel eyebrow="Record against rhetoric" title="What you said and what you did">
            <Compass g={g} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

/** Compact panel for the popularity page. */
export function PromisePanel() {
  const g = useGame();
  const list = g.gov.pledges;
  const c = pledgeCounts(list);
  if (!list.length) return null;
  return (
    <Panel eyebrow="Promises" title={`${c.kept} kept, ${c.broken} broken, ${c.active} open`} actions={<Button size="sm" variant="ghost" iconRight="chevron" onClick={() => go('promises')}>Full record</Button>}>
      <ul className="el-pledges">
        {list.slice(0, 5).map((p) => (
          <PledgeRow key={p.id} g={g} p={p} />
        ))}
      </ul>
    </Panel>
  );
}
