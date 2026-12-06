import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ConversationMode } from '../../../shared/types';
import {
  abandonConversation,
  aiOpens,
  applyConversationResult,
  endConversationEarly,
  finishConversation,
  meterLabels,
  modeLabel,
  playerSays,
  turnCap,
  type LiveConv,
} from '../../game/conv';
import type { GameState } from '../../game/state';
import { go, useGame, useStore } from '../../game/store';
import { Sparkline } from '../../ui/charts';
import { Button, Delta, Empty } from '../../ui/kit';
import { Reveal, useSequencer } from '../../features/media/reveal';
import { MicButton } from '../../features/media/voice';
import { Portrait, type PortraitKind } from '../../features/art/Portrait';
import type { ConvParticipant } from '../../game/state';

function participantKind(g: GameState, p: ConvParticipant): PortraitKind {
  const c = g.characters.find((x) => x.id === p.characterId);
  if (!c) return /journal|editor|reporter|presenter|correspondent/i.test(p.role) ? 'journalist' : p.characterId || p.personaId ? 'politician' : 'citizen';
  return c.role === 'journalist' ? 'journalist' : c.role === 'foreign_leader' ? 'foreign_leader' : 'politician';
}

function participantColor(g: GameState, p: ConvParticipant): string | undefined {
  const c = g.characters.find((x) => x.id === p.characterId);
  return g.parties.find((x) => x.id === c?.partyId)?.color;
}
import '../../features/media/media.css';
import './conversation.css';

const PLACEHOLDER = (mode: ConversationMode, role: LiveConv['playerRole'], g: GameState) => {
  const t = g.country.titles;
  switch (mode) {
    case 'interview':
      return 'Answer the question. Figures, names and dates land better than slogans.';
    case 'debate':
      return 'Make your case to the audience, or hit back at a rival.';
    case 'questions':
      return role === 'asker' ? `Put your question to the ${t.headOfGov}.` : 'Answer the question. The chamber is listening.';
    case 'press_conference':
      return 'Answer the reporter. Short, specific answers get fewer follow-ups.';
    case 'negotiation':
      return 'Make an offer, or say what you need in return.';
    case 'focus_group':
      return 'Describe a policy to the panel, or ask them a question.';
    default:
      return 'Say what you want from this meeting.';
  }
};

const FOCUS_PROMPTS = ['What worries you most about this?', 'Who do you think would lose out?', 'What would make you trust it?'];

function StageText({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\])/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('[') && p.endsWith(']') ? (
          <em key={i} className="cv-stage">
            {p}
          </em>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function signed(n: number) {
  return `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(Math.round(n))}`;
}

function MeterBar({ value, left, right }: { value: number; left: string; right: string }) {
  const v = Math.max(-100, Math.min(100, value));
  const tone = v > 2 ? 'pos' : v < -2 ? 'neg' : 'faint';
  return (
    <div className="cv-meter-bar" role="meter" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(v)}>
      <div className="cv-track">
        <div className={`cv-fill ${tone}`} style={{ left: `${v >= 0 ? 50 : 50 + v / 2}%`, width: `${Math.abs(v) / 2}%` }} />
        {[-100, -50, 0, 50, 100].map((t) => (
          <span key={t} className={`cv-tick ${t === 0 ? 'is-zero' : ''}`} style={{ left: `${50 + t / 2}%` }} />
        ))}
      </div>
      <div className="cv-meter-ends">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

function Score({ conv, g }: { conv: LiveConv; g: GameState }) {
  const sc = conv.score!;
  const d = sc.deltas;
  const tone = sc.overall >= 60 ? 'pos' : sc.overall < 40 ? 'neg' : '';
  return (
    <section className="cv-result">
      <div className="cv-result-head">
        <div>
          <div className="eyebrow">Assessment</div>
          <div className={`cv-big num ${tone}`}>
            {sc.overall}
            <span className="cv-big-of">/100</span>
          </div>
        </div>
        <p className="cv-verdict">{sc.verdict}</p>
      </div>
      {sc.headline && conv.mode !== 'meeting' && conv.mode !== 'focus_group' && (
        <blockquote className="cv-headline">
          <div className="eyebrow">How the press will report it</div>
          <p>{sc.headline}</p>
        </blockquote>
      )}
      <div className="cv-moments">
        <div>
          <div className="eyebrow pos">Best moment</div>
          <p>{sc.best_moment || 'None recorded.'}</p>
        </div>
        <div>
          <div className="eyebrow neg">Worst moment</div>
          <p>{sc.worst_moment || 'None recorded.'}</p>
        </div>
      </div>
      <div className="cv-deltas">
        {(
          [
            ['Trust', d.trust, g.player.ratings.trust],
            ['Competence', d.competence, g.player.ratings.competence],
            ['Likeability', d.likeability, g.player.ratings.likeability],
            ['Name recognition', d.recognition, g.player.ratings.recognition],
          ] as [string, number | undefined, number][]
        ).map(([k, v]) => (
          <div key={k} className="cv-delta">
            <span className="faint">{k}</span>
            <Delta value={v ?? 0} decimals={0} size={14} />
          </div>
        ))}
        <div className="cv-delta">
          <span className="faint">{g.gov.inPower ? 'Approval' : 'Favourability'}</span>
          <Delta value={sc.approval} decimals={1} suffix=" pts" size={14} />
        </div>
        {conv.mode === 'meeting' && (
          <div className="cv-delta">
            <span className="faint">Standing with the party</span>
            <Delta value={sc.favour_delta ?? 0} decimals={0} size={14} />
          </div>
        )}
      </div>
      {conv.mode === 'meeting' && (
        <div className="cv-deal">
          <div className="eyebrow">Outcome</div>
          <p>{sc.deal || 'Nothing was agreed.'}</p>
        </div>
      )}
      {conv.mode === 'negotiation' && (
        <div className="cv-deal">
          <div className="eyebrow">{sc.deal ? 'Deal' : 'No deal'}</div>
          <p>{sc.deal || 'The talks ended without an agreement.'}</p>
        </div>
      )}
      {conv.mode === 'press_conference' && (
        <div className="cv-outlets">
          <div className="eyebrow">How each outlet took it</div>
          <ul>
            {conv.participants.map((p) => {
              const raw = (sc as { outlets?: { id: string; delta: number }[] }).outlets?.find((o) => o.id === p.id)?.delta;
              const d = Math.round(Math.max(-10, Math.min(10, Number(raw) || 0)));
              return (
                <li key={p.id}>
                  <span>{p.role.split(', ').slice(-1)[0]}</span>
                  <span className={`num ${d > 1 ? 'pos' : d < -1 ? 'neg' : 'faint'}`}>{d > 1 ? 'Impressed' : d < -1 ? 'Unconvinced' : 'Unmoved'}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {conv.scoreOffline && <p className="cv-offline faint">Offline assessment: the scoring service could not be reached, so this was marked on answer detail and audience reaction alone.</p>}
    </section>
  );
}

export function ConversationScreen() {
  const g = useGame();
  const busy = useStore((s) => s.busy);
  const conv = g.activeConv as LiveConv | undefined;
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const opened = useRef<string | null>(null);

  const convId = conv?.id;
  const empty = !!conv && conv.lines.length === 0;
  useEffect(() => {
    if (!convId || !empty || opened.current === convId) return;
    opened.current = convId;
    void aiOpens();
  }, [convId, empty]);

  // lines that arrive while the screen is open are revealed progressively; older ones show at once
  const baseline = useRef({ id: '', n: 0 });
  if (conv && baseline.current.id !== conv.id) baseline.current = { id: conv.id, n: conv.lines.length };
  const animate = useMemo(() => (conv?.lines ?? []).map((l, i) => !l.isPlayer && i >= baseline.current.n), [conv?.lines]);
  const seq = useSequencer(animate, conv?.id ?? '');

  const nLines = conv?.lines.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [nLines, busy, conv?.score]);

  const history = useMemo(() => {
    let m = 0;
    const out = [0];
    for (const l of conv?.lines ?? []) {
      if (l.isPlayer && l.meter !== undefined) {
        m = Math.max(-100, Math.min(100, m + l.meter));
        out.push(m);
      }
    }
    return out;
  }, [conv?.lines]);

  if (!conv) {
    const home = g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career';
    return (
      <div className="page cv">
        <div className="cv-col">
          <Empty>
            <p>There is no session in progress.</p>
            <Button variant="primary" onClick={() => go(home)} style={{ marginTop: 12 }}>
              Back to {home === 'briefing' ? 'the briefing' : home}
            </Button>
          </Empty>
        </div>
      </div>
    );
  }

  const waiting = busy === 'conv';
  const scoring = busy === 'conv-score';
  const labels = meterLabels(conv.mode);
  const mine = conv.lines.filter((l) => l.isPlayer).length;
  const cap = turnCap(conv.mode);
  const ai = conv.participants.filter((p) => p.id !== 'moderator' && p.id !== 'chair');
  const responder = ai.length === 1 ? ai[0].name : conv.mode === 'debate' ? 'The rivals are' : conv.mode === 'focus_group' ? 'The panel is' : 'The chamber is';
  const responding = ai.length === 1 ? `${responder} responding…` : `${responder} responding…`;
  const meterTone = conv.meter > 2 ? 'pos' : conv.meter < -2 ? 'neg' : 'faint';
  const lineMeter = (m: number) => `${labels.label.toLowerCase()} ${signed(m)}`;

  const send = () => {
    const t = text.trim();
    if (!t || waiting) return;
    setText('');
    void playerSays(t);
  };

  const title: ReactNode = conv.title;

  return (
    <div className="page cv">
      <div className="cv-col">
        <header className="cv-head">
          <div className="eyebrow">{modeLabel(conv.mode, g)}</div>
          <h1>{title}</h1>
          <p className="cv-topic">{conv.topic}</p>
          <ul className="cv-people">
            {conv.participants.map((p) => (
              <li key={p.id} className="cv-person">
                <Portrait id={p.characterId ?? p.personaId ?? p.id} name={p.name} kind={participantKind(g, p)} role={p.role} color={participantColor(g, p)} size={40} />
                <span className="cv-name">{p.name}</span>
                <span className="cv-role">{p.role}</span>
              </li>
            ))}
            <li className="is-player cv-person">
              <Portrait id="player" name={g.player.name} kind="politician" role={g.office} age={g.player.age} gender={g.player.gender} color={g.parties.find((x) => x.id === g.playerPartyId)?.color} size={40} />
              <span className="cv-name">{g.player.name}</span>
              <span className="cv-role">{g.office}</span>
            </li>
          </ul>
          <div className="cv-meter">
            <div className="cv-meter-top">
              <span className="eyebrow">{labels.label}</span>
              <span className={`num cv-meter-val ${meterTone}`}>{signed(conv.meter)}</span>
              <span className="cv-spark">
                <Sparkline data={history} width={120} height={26} color="var(--party)" />
              </span>
            </div>
            <MeterBar value={conv.meter} left={labels.left} right={labels.right} />
          </div>
        </header>

        <div className="cv-transcript" aria-live="polite" aria-busy={seq.running} onClick={seq.running ? seq.skipAll : undefined}>
          {conv.lines.map((l, i) => {
            const st = seq.stateOf(i);
            if (st === 'wait') return null;
            return (
            <article key={i} className={`cv-line ${l.isPlayer ? 'is-player' : ''}`}>
              <div className="cv-who">
                <span className="cv-name">{l.speaker}</span>
                <span className="cv-role">{l.role}</span>
              </div>
              <p className="cv-text">
                <Reveal text={l.text} state={st} onDone={() => seq.finish(i)} render={(shown) => <StageText text={shown} />} />
              </p>
              {l.isPlayer && l.meter !== undefined && (
                <div className="cv-note num">
                  <span className={l.meter > 0 ? 'pos' : l.meter < 0 ? 'neg' : ''}>{lineMeter(l.meter)}</span>
                  {l.note ? <span>{`: ${l.note}`}</span> : null}
                </div>
              )}
            </article>
            );
          })}
          {waiting && (
            <div className="cv-skel" role="status" aria-label={conv.lines.length ? responding : 'The session is opening'}>
              <span />
              <span />
              <span />
            </div>
          )}
          <div ref={endRef} className="cv-end" />
        </div>

        {conv.offline && !conv.score && <p className="cv-offline faint">Running offline: scripted questions are standing in for the AI participants.</p>}

        {scoring && (
          <div className="cv-skel" role="status" aria-label="Marking the session">
            <span />
            <span />
            <span />
            <span />
          </div>
        )}

        {conv.score ? (
          <>
            <Score conv={conv} g={g} />
            <div className="cv-actions">
              <Button variant="primary" size="lg" iconRight="chevron" onClick={applyConversationResult}>
                Continue
              </Button>
            </div>
          </>
        ) : conv.done ? (
          <section className="cv-composer cv-done">
            <div>
              <div className="eyebrow">Session over</div>
              <p className="muted">That is the end of the session. Have it assessed to see how it landed.</p>
            </div>
            <div className="row">
              <Button variant="ghost" onClick={abandonConversation} disabled={scoring}>
                Leave without scoring
              </Button>
              <Button variant="primary" disabled={scoring} onClick={() => void finishConversation()}>
                {scoring ? 'Scoring' : 'Score this session'}
              </Button>
            </div>
          </section>
        ) : (
          <section className="cv-composer">
            {conv.mode === 'focus_group' && (
              <div className="cv-prompts">
                {FOCUS_PROMPTS.map((p) => (
                  <button key={p} type="button" className="cv-prompt" onClick={() => setText((t) => (t ? `${t} ${p}` : p))} disabled={waiting}>
                    {p}
                  </button>
                ))}
              </div>
            )}
            <textarea
              className="textarea"
              value={text}
              placeholder={PLACEHOLDER(conv.mode, conv.playerRole, g)}
              disabled={waiting || conv.lines.length === 0}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={4}
              maxLength={1200}
            />
            <MicButton onText={(chunk) => setText((t) => `${t.trimEnd()}${t.trim() ? ' ' : ''}${chunk}`.slice(0, 1200))} disabled={waiting || conv.lines.length === 0} />
            <div className="cv-composer-foot">
              <span className="num faint">
                {text.length}/1200 · {mine}/{cap}
              </span>
              <span className="grow" />
              <Button
                variant="ghost"
                onClick={() => (mine > 0 ? endConversationEarly() : abandonConversation())}
                disabled={waiting}
              >
                {mine > 0 ? 'End session' : 'Leave'}
              </Button>
              <Button variant="primary" iconRight="chevron" onClick={send} disabled={!text.trim() || waiting} title="Ctrl or Cmd + Enter">
                Send
              </Button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
