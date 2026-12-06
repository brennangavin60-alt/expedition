import { useEffect } from 'react';
import { fmtMoney } from '../../game/selectors';
import { go, update, useGame } from '../../game/store';
import { Button, Panel, Tag } from '../../ui/kit';
import { writeDemandText } from './ai';
import { inOffice, useWorldReady } from './common';
import { openIssues } from './diplomacy';
import { answerDonation, moodLabel } from './groups';
import { activeReferendum } from './referendum';
import { partnerById } from './partners';
import { world } from './types';

/** Briefing side panel: how the organisations stand, protests this year, donation offers. */
export function PressurePanel() {
  const g = useGame();
  useWorldReady();
  const year = g.year;
  // demands in the groups' own words, once a year; the checkable demands are already there
  useEffect(() => {
    if (g.pressure.length && g.pressure[0].demandsYear === year) void writeDemandText();
  }, [year, g.pressure.length]);
  const protests = g.protests.filter((p) => p.active && p.year === year - 0).slice(0, 3);
  const offers = g.donations.filter((d) => d.status === 'offered');
  const sorted = [...g.pressure].sort((a, b) => a.mood - b.mood);
  return (
    <Panel
      eyebrow="Who is watching"
      title="Pressure groups"
      actions={
        <Button variant="ghost" size="sm" onClick={() => go('society')}>
          Society
        </Button>
      }
    >
      <div className="wd-brief">
        {sorted.map((p) => (
          <div key={p.id} className="wd-brief-row">
            <span>{p.name.replace(/^(Irish|British|American|German|French|Italian|Spanish|Greek|Portuguese|Dutch|Swedish|Polish|Japanese|Canadian|Australian|Argentine) /, '')}</span>
            <Tag tone={p.mood >= 15 ? 'pos' : p.mood <= -40 ? 'neg' : 'neutral'}>{moodLabel(p.mood)}</Tag>
          </div>
        ))}
        {sorted[0] && sorted[0].asks?.[0] && (
          <p className="wd-note">
            Angriest: {sorted[0].name}. {sorted[0].voice ?? sorted[0].asks[0].text + '.'}
          </p>
        )}
        {protests.map((p) => (
          <p key={p.id} className="wd-note neg">
            {p.title}.
          </p>
        ))}
        {offers.map((d) => (
          <div key={d.id} className="wd-don">
            <div className="spread">
              <strong style={{ fontSize: 13.5 }}>Donation offer: {d.donor}</strong>
              <span className="num" style={{ fontSize: 13 }}>
                {fmtMoney(g, d.amount / 1000)}
              </span>
            </div>
            <span className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>
              They want: {d.interest} A donor scandal follows if you pay them back.
            </span>
            <div className="wd-don-actions">
              <Button size="sm" variant="primary" onClick={() => update((s) => answerDonation(s, d.id, true))}>
                Accept
              </Button>
              <Button size="sm" variant="secondary" onClick={() => update((s) => answerDonation(s, d.id, false))}>
                Decline
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/** Briefing side panel: summits and disputes waiting for an answer. */
export function DiplomacyNudge() {
  const g = useGame();
  useWorldReady();
  const open = openIssues(g);
  const all = world(g).diplomacy.issues.filter((i) => i.year === g.year);
  if (!all.length) return null;
  return (
    <Panel
      eyebrow="Foreign affairs"
      title={open.length ? `${open.length} on the table` : 'Diplomacy settled'}
      actions={
        <Button variant={open.length ? 'primary' : 'ghost'} size="sm" onClick={() => go('diplomacy')}>
          {open.length ? 'Answer' : 'View'}
        </Button>
      }
    >
      <div className="wd-brief">
        {all.map((i) => (
          <div key={i.id} className="wd-brief-row">
            <span>{i.title}</span>
            <Tag tone={i.resolved ? 'neutral' : 'accent'}>{i.resolved ? 'Answered' : partnerById(g, i.partnerId)?.name ?? 'Open'}</Tag>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/** Briefing side panel: a referendum the constitution requires, or one already under way. */
export function ReferendumNudge() {
  const g = useGame();
  const r = activeReferendum(g);
  if (!r) return null;
  return (
    <Panel
      eyebrow={r.calledBy === 'required' ? 'Required by the constitution' : 'Referendum under way'}
      title={r.question}
      actions={
        <Button variant="primary" size="sm" onClick={() => go('referendum')}>
          Campaign
        </Button>
      }
    >
      <p className="muted" style={{ fontSize: 13 }}>
        Poll: yes <span className="num">{r.yesPoll.toFixed(0)}%</span>. The vote is held when you sign this year.
      </p>
    </Panel>
  );
}

/** Results page: the referendum held this year. */
export function ReferendumResult() {
  const g = useGame();
  const r = [...g.referendums].reverse().find((x) => x.phase === 'done' && x.year === g.gov.lastResults?.year);
  if (!r?.result) return null;
  const side = r.playerSide;
  const won = side === 'neutral' ? undefined : r.result.passed === (side === 'yes');
  return (
    <Panel
      eyebrow="Referendum"
      title={`${r.result.passed ? 'Yes' : 'No'} wins ${Math.max(r.result.yes, 100 - r.result.yes).toFixed(1)}%`}
      actions={
        <Button variant="secondary" size="sm" onClick={() => go('referendum')}>
          Referendum night
        </Button>
      }
    >
      <div className="col" style={{ gap: 6 }}>
        <p style={{ fontSize: 14 }}>{r.question}</p>
        <span className={won === undefined ? 'muted' : won ? 'pos' : 'neg'} style={{ fontSize: 13 }}>
          {won === undefined ? 'You stayed neutral.' : won ? 'Your side won.' : 'Your side lost.'} Turnout {r.result.turnout}%.
        </span>
      </div>
    </Panel>
  );
}

export { inOffice };
