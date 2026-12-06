import { useState } from 'react';
import type { TradePartner } from '../../../shared/types';
import { go, update, useGame } from '../../game/store';
import { Button, Delta, Empty, Meter, Panel, Tag } from '../../ui/kit';
import { Sparkline } from '../../ui/charts';
import { EffectChips, KIND_LABEL, useWorldReady } from './common';
import { issuesOf, resolveIssue, startNegotiation } from './diplomacy';
import { NegotiationPanel } from './NegotiationPanel';
import { leaderOfPartner, partnerById, relLabel } from './partners';
import type { DiplomacyIssue } from './types';
import { world } from './types';

function PartnerCard({ p }: { p: TradePartner }) {
  const g = useGame();
  const leader = leaderOfPartner(g, p);
  const hist = (p.history ?? []).map((h) => h.relationship);
  const since = p.relationship - (p.baseline ?? p.relationship);
  return (
    <div className="wd-partner">
      <div className="wd-partner-top">
        <div className="col" style={{ gap: 2 }}>
          <h4>{p.name}</h4>
          {leader && (
            <span className="wd-leader">
              {leader.name}, {leader.title.split(',')[0]}
            </span>
          )}
        </div>
        <div className="row" style={{ gap: 6 }}>
          {p.member && <Tag tone="accent">Member</Tag>}
          <Tag tone={p.relationship >= 25 ? 'pos' : p.relationship < -25 ? 'neg' : 'neutral'}>{relLabel(p.relationship)}</Tag>
        </div>
      </div>
      <Meter value={p.relationship} leftLabel="Hostile" rightLabel="Close" />
      <div className="wd-trade">
        <span>
          Share of exports <b className="num">{p.tradeShare}%</b>
        </span>
        <span>
          Exposure <b className="num">{p.exposure?.toFixed(0)}%</b> of GDP
        </span>
        <span className="row" style={{ gap: 6 }}>
          Since the start <Delta value={since} decimals={0} good={1} />
        </span>
        {hist.length > 1 && <Sparkline data={hist} width={96} height={22} color="var(--text-2)" />}
      </div>
      {p.issue && <p className="wd-issueline">{p.issue}</p>}
    </div>
  );
}

function IssueCard({ issue, onTalk }: { issue: DiplomacyIssue; onTalk: () => void }) {
  const g = useGame();
  const partner = partnerById(g, issue.partnerId);
  const leader = partner ? leaderOfPartner(g, partner) : undefined;
  if (!partner) return null;
  const r = issue.resolved;
  return (
    <Panel eyebrow={`${KIND_LABEL[issue.kind]} · ${g.year}`} title={issue.title}>
      <div className="wd-issue">
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.55 }}>{issue.brief}</p>
        {r ? (
          <div className={`wd-outcome ${r.how === 'lapsed' || r.how === 'no_deal' ? 'is-bad' : 'is-good'}`}>
            <strong>{r.label}</strong>
            <EffectChips e={r.effects} partner={partner.name} />
            <span className="wd-note">{r.applied ? 'Landed in this year\'s results.' : 'Lands when you sign this year\'s package.'}</span>
          </div>
        ) : (
          <>
            <div className="wd-opts" role="group" aria-label={`Options: ${issue.title}`}>
              {issue.options.map((o) => (
                <button key={o.id} className="choice wd-opt" onClick={() => update((s) => resolveIssue(s, issue.id, o.id))}>
                  <strong>{o.label}</strong>
                  <span className="wd-detail">{o.detail}</span>
                  <EffectChips e={o.effects} partner={partner.name} />
                </button>
              ))}
            </div>
            {issue.negotiable && (
              <div className="row wrap">
                <Button variant="primary" onClick={onTalk}>
                  Negotiate with {leader?.name ?? 'their envoy'}
                </Button>
                <span className="wd-note">Up to four exchanges. A good deal beats the options above; no deal leaves you worse off than declining.</span>
              </div>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}

export function DiplomacyScreen() {
  const g = useGame();
  useWorldReady();
  const [talkId, setTalkId] = useState<string | null>(null);
  const issues = issuesOf(g);
  const neg = world(g).diplomacy.neg;
  const recent = world(g).diplomacy.issues.filter((i) => i.year < g.year && i.resolved).slice(-5).reverse();

  const talk = (i: DiplomacyIssue) => {
    update((s) => void startNegotiation(s, i.id));
    setTalkId(i.id);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Foreign affairs</div>
          <h1>Diplomacy</h1>
          <p className="sub">Who we trade with, how they feel about us, and what is on the table this year. Every choice has a price somewhere else.</p>
        </div>
      </div>
      <div className="wd-split">
        <div className="wd-col">
          {issues.length === 0 && (
            <Empty>Nothing on the table this year. Relationships drift back towards where they started unless you tend them.</Empty>
          )}
          {issues.map((i) =>
            talkId === i.id || (neg && !neg.done && neg.issueId === i.id && !i.resolved) ? (
              <NegotiationPanel key={i.id} issue={i} onClose={() => setTalkId(null)} />
            ) : (
              <IssueCard key={i.id} issue={i} onTalk={() => talk(i)} />
            ),
          )}
          {recent.length > 0 && (
            <Panel eyebrow="Earlier" title="What you agreed before">
              <div className="col" style={{ gap: 10 }}>
                {recent.map((i) => (
                  <div key={i.id} className="wd-brief-row">
                    <span>
                      <span className="faint num">{i.year}</span> {i.title}
                    </span>
                    <Tag tone={i.resolved!.effects.rel >= 3 ? 'pos' : i.resolved!.effects.rel <= -3 ? 'neg' : 'neutral'}>{i.resolved!.label}</Tag>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
        <Panel eyebrow="Relationships" title="Partners and blocs" actions={<Button variant="ghost" size="sm" onClick={() => go('world')}>League table</Button>}>
          {g.partners.length === 0 ? <Empty>No partners yet.</Empty> : g.partners.map((p) => <PartnerCard key={p.id} p={p} />)}
          <p className="wd-note" style={{ marginTop: 12 }}>
            Shares and exposure are rounded estimates. Warmer relations add a little to growth; cooler ones take a little away. Foreign leaders are fictional.
          </p>
        </Panel>
      </div>
    </div>
  );
}
