import { useEffect, useMemo, useState } from 'react';
import { buildConstituencies } from '../../engine/elections';
import { isStv } from '../../engine/stv';
import { api, withFallback } from '../../game/api';
import { fmtMoney } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { getGame, update } from '../../game/store';
import { Icon } from '../../ui/Icon';
import { Button, Empty, Panel, Tag, toast } from '../../ui/kit';
import { RECRUIT_COST, buildSlate, candidatePool, electionYear, profileLine, slateViews } from './campaign';
import { elSys, readEl } from './state';

const MAX_RUN = 3;

function setRun(ids: string[], n: number) {
  update((s) => {
    const e = elSys(s);
    if (e.slate.year !== electionYear(s)) e.slate = { year: electionYear(s), run: {}, assign: {} };
    for (const id of ids) e.slate.run[id] = n;
  });
}

function assign(candidateId: string, constituencyId: string) {
  update((s) => {
    const e = elSys(s);
    if (e.slate.year !== electionYear(s)) e.slate = { year: electionYear(s), run: {}, assign: {} };
    e.slate.assign[candidateId] = constituencyId;
  });
}

export function CandidatesTab({ g }: { g: GameState }) {
  const found = g.career.path === 'found';
  const pool = useMemo(() => candidatePool(g), [g.career.candidates, g.seed, g.sys.elections]);
  const views = useMemo(() => slateViews(g), [g.parties, g.career.candidates, g.sys.elections, g.approval]);
  const slate = useMemo(() => buildSlate(g), [g.career.candidates, g.sys.elections]);
  const cons = useMemo(() => buildConstituencies(g.country), [g.country]);
  const [sel, setSel] = useState(g.player.regionId);
  const stv = isStv(g.country);
  const regionName = (id: string) => g.country.regions.find((r) => r.id === id)?.name ?? id;

  // short blurbs from the AI for any recruit who has none; the profile line is the fallback
  const missing = pool.filter((c) => !readEl(g).blurbs[c.id]).map((c) => c.id).join(',');
  useEffect(() => {
    if (!missing) return;
    const cur = getGame();
    const todo = candidatePool(cur).filter((c) => !readEl(cur).blurbs[c.id]);
    if (!todo.length) return;
    let alive = true;
    withFallback(
      () =>
        api<{ blurbs: { id: string; blurb: string }[] }>('/ext/elections/candidate-blurbs', {
          country: cur.country.name,
          party: cur.parties.find((p) => p.id === cur.playerPartyId)?.name,
          candidates: todo.map((c) => ({ id: c.id, name: c.name, age: c.age, background: c.background, home: regionName(c.regionId), strengths: c.strengths, weakness: c.weakness })),
        }),
      () => ({ blurbs: todo.map((c) => ({ id: c.id, blurb: profileLine(c, regionName(c.regionId)) })) }),
    ).then(({ data }) => {
      if (!alive) return;
      update((s) => {
        const e = elSys(s);
        for (const b of data.blurbs) if (b.blurb?.trim()) e.blurbs[b.id] = b.blurb.trim();
      });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing]);

  if (!found) {
    return (
      <Panel eyebrow="Candidates" title="Your party picks its own">
        <p className="muted">{g.parties.find((p) => p.id === g.playerPartyId)?.name} already has a candidate selection process. Only a party you founded asks you to recruit and place candidates.</p>
      </Panel>
    );
  }

  const run = slate?.run ?? {};
  const contested = cons.filter((c) => (run[c.id] ?? 0) > 0).length;
  const regionViews = views.filter((v) => v.constituency.regionId === sel);
  const canRecruit = g.career.funds >= RECRUIT_COST;
  const recruit = () => {
    if (g.career.funds < RECRUIT_COST) return;
    update((s) => {
      if (s.career.funds < RECRUIT_COST) return;
      s.career.funds -= RECRUIT_COST;
      s.career.candidates += 1;
    });
    toast('Another candidate has agreed to stand.', 'good');
  };

  return (
    <div className="grid g-main el-grid">
      <div className="col" style={{ gap: 'var(--gap)' }}>
        <Panel
          eyebrow="Your slate"
          title="Where you stand and how many run"
          actions={
            <span className="faint num">
              {contested} of {cons.length} constituencies
            </span>
          }
        >
          <p className="muted el-note">
            A new party only appears on ballots where it has people. Where you do stand, your vote is more concentrated, so a thin slate is not a wipe-out.{' '}
            {stv ? 'Under PR-STV a second candidate can win a second seat in a strong area, but in a weak one it splits first preferences and the weaker candidate is eliminated before transfers can help.' : 'A second candidate in the same constituency takes votes from the first.'}
          </p>
          <div className="el-chips">
            {g.country.regions.map((r) => (
              <button key={r.id} className={`el-chip ${sel === r.id ? 'is-on' : ''}`} onClick={() => setSel(r.id)} aria-pressed={sel === r.id}>
                {r.name}
              </button>
            ))}
          </div>
          <div className="spread el-region-bar">
            <span className="muted">
              Set every constituency in {regionName(sel)} at once
            </span>
            <div className="row" style={{ gap: 6 }}>
              {[0, 1, 2].map((n) => (
                <Button key={n} size="sm" variant="secondary" onClick={() => setRun(regionViews.map((v) => v.constituency.id), n)}>
                  {n === 0 ? 'Stand down' : `Run ${n}`}
                </Button>
              ))}
            </div>
          </div>
          <ul className="el-cons">
            {regionViews.slice(0, 50).map((v) => {
              const n = run[v.constituency.id] ?? 0;
              const expected = (v.share / 100) * v.constituency.seats;
              const split = n > v.recommended;
              return (
                <li key={v.constituency.id} className="el-con">
                  <div className="el-con-name">
                    <span>{v.constituency.name}</span>
                    <span className="faint num">{v.constituency.seats} seat{v.constituency.seats > 1 ? 's' : ''}</span>
                  </div>
                  <span className="faint num el-con-you">
                    {v.share.toFixed(1)}%, about {expected.toFixed(1)} seats
                  </span>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    {v.named.map((c) => (
                      <Tag key={c.id} tone="party">{c.name}</Tag>
                    ))}
                    {split && <Tag tone="neg">Splits the vote</Tag>}
                    {n === 0 && <Tag>Not standing</Tag>}
                    {!split && n > 0 && n < v.recommended && <Tag tone="accent">Room for another</Tag>}
                  </div>
                  <div className="el-stepper" role="group" aria-label={`Candidates in ${v.constituency.name}`}>
                    <button className="el-step-btn" disabled={n <= 0} onClick={() => setRun([v.constituency.id], n - 1)} aria-label="Fewer candidates">
                      <Icon name="minus" size={14} />
                    </button>
                    <span className="num el-step-val">{n}</span>
                    <button className="el-step-btn" disabled={n >= MAX_RUN} onClick={() => setRun([v.constituency.id], n + 1)} aria-label="More candidates">
                      <Icon name="plus" size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {regionViews.length > 50 && <p className="faint">Showing 50 of {regionViews.length}. Use the buttons above to set the rest in one go.</p>}
        </Panel>
      </div>

      <div className="col" style={{ gap: 'var(--gap)' }}>
        <Panel eyebrow="Recruits" title={`${pool.length} candidate${pool.length === 1 ? '' : 's'}`} actions={<Button size="sm" variant="secondary" disabled={!canRecruit} onClick={recruit}>Recruit one ({fmtMoney(g, RECRUIT_COST / 1000)})</Button>}>
          {pool.length === 0 ? (
            <Empty>No one has agreed to stand yet. Recruit from here or from the career screen. Without named candidates, a paper candidate fills each ballot you reach.</Empty>
          ) : (
            <ul className="el-cands">
              {pool.map((c) => {
                const where = slate?.named && Object.entries(slate.named).find(([, list]) => list.some((x) => x.id === c.id))?.[0];
                const local = cons.filter((x) => x.regionId === c.regionId);
                return (
                  <li key={c.id} className="el-cand">
                    <div className="spread">
                      <strong>{c.name}</strong>
                      <span className="faint num">{c.age}</span>
                    </div>
                    <div className="muted">{readEl(g).blurbs[c.id] ?? profileLine(c, regionName(c.regionId))}</div>
                    <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                      {c.strengths.map((s) => (
                        <Tag key={s} tone="pos">{s}</Tag>
                      ))}
                      <Tag tone="neg">{c.weakness}</Tag>
                    </div>
                    <label className="field el-assign">
                      <span className="faint">Stands in</span>
                      <select className="select" value={where ?? ''} onChange={(e) => assign(c.id, e.target.value)}>
                        {local.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                        {cons.filter((x) => x.regionId !== c.regionId && x.id === where).map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
