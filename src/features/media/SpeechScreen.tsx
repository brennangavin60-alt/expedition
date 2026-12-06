import { useMemo, useRef } from 'react';
import { GROUP_LABELS } from '../../../shared/types';
import { oppositionLeader } from '../../game/selectors';
import { go, useGame, useStore } from '../../game/store';
import { Button, Delta, Empty, Panel, Tag } from '../../ui/kit';
import { KIND_LABEL } from './outlets';
import { Reveal, useSequencer } from './reveal';
import { abandonSpeech, finishSpeech, occasionLabel, setSpeechText, speechEffects, speechWords, submitSpeech } from './speech';
import { mediaOf, type SpeechResult } from './state';
import { MicButton } from './voice';
import './media.css';

const PLACEHOLDER: Record<string, string> = {
  budget: 'Open with what the package is for. Say who pays, who gains and what it costs.',
  conference: 'Speak to the hall, and to the country behind it. Give members something specific.',
  election_launch: 'Say why you are asking for their vote, in a line they could repeat at the door.',
  concession: 'Accept the result, congratulate the winner, thank your team and say what comes next.',
  victory: 'Thank them, speak to those who voted against you, and say what happens in the first hundred days.',
};

function Score({ label, value }: { label: string; value: number }) {
  const tone = value >= 60 ? 'pos' : value < 40 ? 'neg' : 'faint';
  return (
    <div className="md-score">
      <div className="md-score-top">
        <span className="faint">{label}</span>
        <span className={`num md-score-val ${tone}`}>{value}</span>
      </div>
      <div className="md-bar" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
        <span className={`md-bar-fill ${tone}`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="md-skel" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

const toneTag = { warm: 'pos', hostile: 'neg', neutral: 'neutral' } as const;

function Result({ result, fresh }: { result: SpeechResult; fresh: boolean }) {
  const g = useGame();
  const opp = oppositionLeader(g);
  const sp = mediaOf(g).speech!;
  const effects = useMemo(() => (sp.result?.effects?.length ? sp.result.effects : speechEffects(sp, g)), [sp, g]);

  const items: string[] = [...result.press.map((p) => p.quote), result.opposition, ...result.social.map((p) => p.text), result.citizen?.text ?? ''];
  const animate = useMemo(() => items.map(() => fresh), [fresh, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const seq = useSequencer(animate, sp.id);
  const at = (i: number, text: string) => <Reveal text={text} state={seq.stateOf(i)} onDone={() => seq.finish(i)} />;
  const oppIdx = result.press.length;
  const socialIdx = oppIdx + 1;
  const citIdx = socialIdx + result.social.length;
  const total = result.overall;
  const tone = total >= 60 ? 'pos' : total < 40 ? 'neg' : '';

  return (
    <div className="md-result">
      <section className="md-card md-assess">
        <div className="md-assess-head">
          <div>
            <div className="eyebrow">Assessment</div>
            <div className={`md-big num ${tone}`}>
              {total}
              <span className="md-big-of">/100</span>
            </div>
          </div>
          <div className="md-scores">
            <Score label="Clarity" value={result.clarity} />
            <Score label="Credibility" value={result.credibility} />
          </div>
        </div>
        <p className="md-verdict">{result.verdict}</p>
        {(result.bestLine || result.weakestLine) && (
          <div className="md-lines">
            {result.bestLine && (
              <div>
                <div className="eyebrow pos">Strongest line</div>
                <p>“{result.bestLine}”</p>
              </div>
            )}
            {result.weakestLine && (
              <div>
                <div className="eyebrow neg">Weakest line</div>
                <p>“{result.weakestLine}”</p>
              </div>
            )}
          </div>
        )}
      </section>

      <Panel eyebrow="How it landed" title="Voter groups">
        <ul className="md-groups">
          {result.groups.map((gr) => (
            <li key={gr.group}>
              <span>{GROUP_LABELS[gr.group]}</span>
              <Delta value={gr.delta} decimals={1} size={13} />
              <span className="faint md-why">{gr.why}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="md-cols">
        <Panel eyebrow="The press" title="Reaction">
          <ul className="md-quotes" onClick={seq.skipAll}>
            {result.press.map((p, i) => (
              <li key={p.outletId} className={seq.stateOf(i) === 'wait' ? 'is-wait' : ''}>
                <div className="md-quote-top">
                  <strong>{p.outlet}</strong>
                  <Tag tone={toneTag[p.tone]}>{p.tone === 'warm' ? 'Warm' : p.tone === 'hostile' ? 'Hostile' : 'Measured'}</Tag>
                  <span className="faint">{KIND_LABEL[g.newspapers.find((n) => n.id === p.outletId)?.kind ?? 'broadsheet']}</span>
                </div>
                <p className="md-quote">{at(i, p.quote)}</p>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="md-stack">
          <Panel eyebrow={opp ? `${opp.name}, ${opp.title}` : 'The opposition'} title="Response">
            <blockquote className="md-opp">{at(oppIdx, result.opposition)}</blockquote>
          </Panel>
          {result.citizen && (
            <Panel eyebrow={`${result.citizen.name}, ${result.citizen.place}`} title="Someone you are following">
              <p className="md-citizen">{at(citIdx, result.citizen.text)}</p>
            </Panel>
          )}
        </div>
      </div>

      {result.social.length > 0 && (
        <Panel eyebrow="Online" title="Social feed">
          <ul className="md-social">
            {result.social.map((p, i) => (
              <li key={p.handle + i} className={seq.stateOf(socialIdx + i) === 'wait' ? 'is-wait' : ''}>
                <div className="md-quote-top">
                  <strong>{p.name}</strong>
                  <span className="faint">{p.handle}</span>
                  <Tag tone={p.stance === 'for' ? 'pos' : p.stance === 'against' ? 'neg' : 'neutral'}>{p.stance === 'for' ? 'For' : p.stance === 'against' ? 'Against' : 'Mixed'}</Tag>
                </div>
                <p>{at(socialIdx + i, p.text)}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel eyebrow="What it changes" title="Effects">
        <div className="md-effects">
          {effects
            .filter((e) => !e.group)
            .map((e) => (
              <div key={e.label} className="md-effect">
                <span className="faint">{e.label}</span>
                <Delta value={e.value} decimals={Number.isInteger(e.value) ? 0 : 1} suffix={e.unit} size={13} />
              </div>
            ))}
        </div>
        {effects.some((e) => e.group === 'press') && (
          <>
            <div className="eyebrow" style={{ margin: '14px 0 6px' }}>Standing with each outlet</div>
            <div className="md-effects">
              {effects
                .filter((e) => e.group === 'press')
                .map((e) => (
                  <div key={e.label} className="md-effect">
                    <span className="faint">{e.label}</span>
                    <Delta value={e.value} decimals={0} size={13} />
                  </div>
                ))}
            </div>
          </>
        )}
        {g.gov.inPower && g.phase === 'government' && (sp.occasion === 'budget' || sp.occasion === 'conference') && <p className="faint md-note">Approval and group swings show up, labelled, in this year’s results.</p>}
      </Panel>

      <div className="md-actions">
        <Button variant="primary" size="lg" iconRight="chevron" onClick={finishSpeech}>
          Continue
        </Button>
      </div>
    </div>
  );
}

export function SpeechScreen() {
  const g = useGame();
  const busy = useStore((s) => s.busy);
  const sp = mediaOf(g).speech;
  const sawBusy = useRef(false);
  if (busy === 'speech') sawBusy.current = true;

  if (!sp) {
    const home = g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career';
    return (
      <div className="page md">
        <div className="md-col">
          <Empty>
            <p>There is no speech to write right now.</p>
            <Button variant="primary" onClick={() => go(home)} style={{ marginTop: 12 }}>
              Back
            </Button>
          </Empty>
        </div>
      </div>
    );
  }

  const scoring = busy === 'speech';
  const words = speechWords(sp.text);
  const ready = words >= 8;
  const opp = oppositionLeader(g);
  const addVoice = (chunk: string) => setSpeechText(`${sp.text.trimEnd()}${sp.text.trim() ? ' ' : ''}${chunk}`);

  return (
    <div className="page md">
      <div className="md-col">
        <header className="md-head">
          <div className="eyebrow">{occasionLabel(sp.occasion)}</div>
          <h1>{sp.title}</h1>
          <p className="md-stakes">{sp.stakes}</p>
        </header>

        {!sp.result && (
          <div className="md-write">
            <aside className="md-notes">
              <Panel eyebrow="Before you speak" title="What is expected">
                <ul className="md-list">
                  {sp.expected.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Panel>
              <Panel eyebrow="Listening" title="Who is watching">
                <ul className="md-watch">
                  {sp.watching.map((k) => (
                    <li key={k}>
                      <span>{GROUP_LABELS[k]}</span>
                      <span className="num faint">{Math.round(g.groups[k])}% approve</span>
                    </li>
                  ))}
                  {opp && (
                    <li>
                      <span>{opp.name}</span>
                      <span className="faint">will respond</span>
                    </li>
                  )}
                </ul>
              </Panel>
            </aside>

            <section className="md-composer">
              <label htmlFor="md-speech" className="eyebrow">
                Your speech
              </label>
              <textarea
                id="md-speech"
                className="textarea md-textarea"
                value={sp.text}
                placeholder={PLACEHOLDER[sp.occasion]}
                readOnly={scoring}
                maxLength={3000}
                rows={12}
                onChange={(e) => setSpeechText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && ready && !scoring) {
                    e.preventDefault();
                    void submitSpeech();
                  }
                }}
              />
              <MicButton onText={addVoice} disabled={scoring} label="Dictate your speech" />
              {scoring && <Skeleton />}
              <div className="md-foot">
                <span className="num faint">
                  {words} words{!ready ? ' · at least 8 to deliver' : ''}
                </span>
                <span className="grow" />
                <Button variant="ghost" onClick={abandonSpeech} disabled={scoring}>
                  Leave
                </Button>
                <Button variant="primary" iconRight="chevron" onClick={() => void submitSpeech()} disabled={!ready || scoring} title="Ctrl or Cmd + Enter">
                  {scoring ? 'Reading the room' : 'Deliver the speech'}
                </Button>
              </div>
            </section>
          </div>
        )}

        {sp.result && (
          <>
            <blockquote className="md-text">{sp.text}</blockquote>
            {sp.offline && <p className="faint md-note">Offline assessment: the scoring service could not be reached, so this was marked on length, specifics and structure. Reactions are templates.</p>}
            <Result result={sp.result} fresh={sawBusy.current} />
          </>
        )}
      </div>
    </div>
  );
}
