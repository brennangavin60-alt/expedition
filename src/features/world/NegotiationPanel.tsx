import { useEffect, useRef, useState } from 'react';
import { getGame, update, useGame } from '../../game/store';
import { Button, Panel, Tag } from '../../ui/kit';
import { closingLine, leaderReply, readTypedOffer } from './ai';
import { EffectChips, Chips } from './common';
import { addLeaderLine, applyOffer, effectChips, settleNegotiation } from './diplomacy';
import { leaderOfPartner, partnerById } from './partners';
import type { DiplomacyIssue, OfferDef } from './types';
import { world } from './types';

const READ: Record<string, string> = {
  far: 'They want a lot more before they can sign.',
  moving: 'Some progress, still a gap.',
  close: 'Nearly there.',
  cold: 'That went badly. Expect them to be guarded.',
};

/** Compact negotiation: up to four exchanges with a fictional foreign leader, ending in a deal or no deal. */
export function NegotiationPanel({ issue, onClose }: { issue: DiplomacyIssue; onClose: () => void }) {
  const g = useGame();
  const neg = world(g).diplomacy.neg;
  const partner = partnerById(g, issue.partnerId);
  const leader = partner ? leaderOfPartner(g, partner) : undefined;
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [neg?.lines.length, busy]);
  if (!neg || neg.issueId !== issue.id || !partner) return null;

  const close = async (n = getGame()) => {
    const talks = world(n).diplomacy.neg;
    if (!talks || talks.done) return;
    setBusy('Closing the talks');
    const line = await closingLine(n, talks.score >= talks.threshold);
    update((s) => void settleNegotiation(s, line));
    setBusy(null);
  };

  const afterReply = async () => {
    const n = getGame();
    const talks = world(n).diplomacy.neg;
    if (talks && talks.round >= talks.maxRounds) await close(n);
  };

  const play = async (def: OfferDef) => {
    if (busy || neg.done) return;
    setBusy(def.label);
    let res: ReturnType<typeof applyOffer>;
    update((s) => void (res = applyOffer(s, { id: def.id })));
    if (!res) return setBusy(null);
    const line = await leaderReply(getGame(), { text: def.label, tag: def.label, type: def.type }, res);
    update((s) => addLeaderLine(s, line));
    await afterReply();
    setBusy(null);
  };

  const say = async () => {
    const t = text.trim();
    if (!t || busy || neg.done) return;
    setText('');
    setPending(t);
    setBusy(t);
    const read = await readTypedOffer(getGame(), t);
    let res: ReturnType<typeof applyOffer>;
    update((s) => void (res = applyOffer(s, { text: t, gen: read.gen, type: read.type, tag: read.tag })));
    setPending(null);
    if (!res) return setBusy(null);
    const line = read.reply || (await leaderReply(getGame(), { text: t, tag: read.tag, type: read.type }, res));
    update((s) => addLeaderLine(s, line));
    await afterReply();
    setBusy(null);
  };

  const resolved = issue.resolved;
  const left = neg.maxRounds - neg.round;
  return (
    <Panel
      eyebrow={`Talks with ${partner.name}`}
      title={leader ? leader.name : 'The envoy'}
      actions={
        <div className="wd-progress" role="img" aria-label={`Exchange ${Math.min(neg.round + (neg.done ? 0 : 1), neg.maxRounds)} of ${neg.maxRounds}`}>
          {Array.from({ length: neg.maxRounds }, (_, i) => (
            <i key={i} className={i < neg.round ? 'is-on' : ''} />
          ))}
        </div>
      }
    >
      <div className="wd-talk">
        <p className="faint" style={{ fontSize: 12.5 }}>
          {leader?.title}. {leader?.personality}
        </p>
        <div className="wd-transcript" aria-live="polite">
          {neg.lines.length === 0 && !pending && <p className="muted" style={{ fontSize: 13.5 }}>Open with an offer. Each concession helps the talks and may cost you at home. You have {neg.maxRounds} exchanges.</p>}
          {neg.lines.map((l, i) => (
            <div key={i} className={`wd-line ${l.who === 'player' ? 'is-player' : ''}`}>
              <div className="wd-who">
                {l.who === 'player' ? g.player.name : leader?.name}
                <span>{l.who === 'player' ? l.tag : leader?.title.split(',')[0]}</span>
              </div>
              <p>{l.text}</p>
            </div>
          ))}
          {pending && (
            <div className="wd-line is-player">
              <div className="wd-who">{g.player.name}</div>
              <p>{pending}</p>
            </div>
          )}
          {busy && (
            <div className="wd-skel" aria-label="The other side is replying">
              <span />
              <span />
              <span />
            </div>
          )}
          <div ref={endRef} />
        </div>

        {neg.done ? (
          <div className={`wd-outcome ${neg.done.deal ? 'is-good' : 'is-bad'}`}>
            <strong>{resolved?.label}</strong>
            {neg.done.deal && resolved?.quality !== undefined && <span className="muted" style={{ fontSize: 13 }}>{resolved.quality >= 0.85 ? 'They gave more than they wanted to.' : resolved.quality >= 0.7 ? 'A fair split of the gains.' : 'It squeaked through; the gains are thinner than hoped.'}</span>}
            {resolved && <EffectChips e={resolved.effects} partner={partner.name} />}
            <span className="wd-note">These land when you sign this year's package.</span>
            <div>
              <Button onClick={onClose}>Back to the table</Button>
            </div>
          </div>
        ) : (
          <>
            {neg.signal && neg.round > 0 && (
              <div className="wd-read">
                <Tag tone={neg.signal === 'cold' ? 'neg' : neg.signal === 'close' ? 'pos' : 'neutral'}>{neg.signal === 'close' ? 'Close' : neg.signal === 'cold' ? 'Cold' : neg.signal === 'moving' ? 'Moving' : 'Far apart'}</Tag>
                <span>{READ[neg.signal]}</span>
              </div>
            )}
            <div className="wd-offers" role="group" aria-label="Your offers">
              {issue.offers!.map((o) => {
                const used = neg.used.includes(o.id);
                const cost = o.cost ? effectChips({ indicators: o.cost.indicators ?? {}, groups: o.cost.groups ?? {}, rel: 0 }, partner.name) : [];
                return (
                  <button key={o.id} className="choice wd-offer" disabled={!!busy || used} onClick={() => play(o)}>
                    <strong>{o.label}</strong>
                    <span className="wd-detail">{used ? 'Already offered.' : o.detail}</span>
                    {!used && cost.length > 0 && <Chips chips={cost} />}
                  </button>
                );
              })}
            </div>
            <form
              className="wd-typed"
              onSubmit={(e) => {
                e.preventDefault();
                void say();
              }}
            >
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or put your own offer to them" maxLength={200} aria-label="Your own offer" disabled={!!busy} />
              <Button type="submit" variant="secondary" disabled={!text.trim() || !!busy}>
                Say it
              </Button>
            </form>
            <div className="spread">
              <span className="faint" style={{ fontSize: 12.5 }}>
                {left} exchange{left === 1 ? '' : 's'} left
              </span>
              <Button variant="ghost" size="sm" disabled={!!busy || neg.round < 2} onClick={() => close()}>
                Close the talks now
              </Button>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
