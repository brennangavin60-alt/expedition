import type { Background, BeliefKey, Country } from '../../../shared/types';
import { BELIEF_KEYS, BELIEF_LABELS } from '../../../shared/types';
import { makeNames } from '../../engine/names';
import { makeRng } from '../../engine/rng';
import { BACKGROUNDS } from '../../game/world';
import type { StartMode } from '../../game/state';
import { Icon } from '../../ui/Icon';
import { PartyChip } from '../../ui/emblems';
import { Button, Panel, Slider, Tag } from '../../ui/kit';
import { Bipolar, Segmented, StepFoot, rankParties, type Draft } from './parts';

const beliefText = (k: BeliefKey) => (v: number) => (Math.abs(v) < 8 ? 'Centre' : `${BELIEF_LABELS[k][v < 0 ? 1 : 2]} ${Math.abs(v)}`);

export function PartyReadout({ draft, country, mode }: { draft: Draft; country: Country; mode: StartMode }) {
  const ranked = rankParties(draft.player.beliefs, country.parties).slice(0, 3);
  const gov = country.parties.find((p) => p.id === country.governingPartyId);
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="eyebrow">Closest party to your beliefs</div>
      {ranked.map((r, i) => (
        <div key={r.party.id} className={`sx-fit ${i === 0 ? 'is-top' : ''}`}>
          <div className="spread">
            <span className="row" style={{ gap: 8 }}>
              <PartyChip color={r.party.color} short={r.party.short} size="sm" />
              <span className={i === 0 ? '' : 'muted'}>{r.party.name}</span>
            </span>
            <span className="num">{r.fit}%</span>
          </div>
          <div className="sx-fitbar">
            <i style={{ width: `${r.fit}%`, background: r.party.color }} />
          </div>
        </div>
      ))}
      {mode !== 'career' && gov && (
        <p className="faint sx-note">
          You will lead {gov.name}, the governing party. Where your beliefs differ from it, expect friction.
        </p>
      )}
    </div>
  );
}

export function PoliticianStep({ draft, country, mode, onChange, onBack, onNext }: { draft: Draft; country: Country; mode: StartMode; onChange: (p: Partial<Draft['player']>) => void; onBack: () => void; onNext: () => void }) {
  const p = draft.player;
  const career = mode === 'career';
  const suggest = () => onChange({ name: makeNames(country.id, makeRng(Math.floor(Math.random() * 1e9), 'suggest'), 1)[0] });
  const ageRange = career ? { min: 21, max: 70 } : { min: 35, max: 75 };

  return (
    <div className="sx-stage sx-wide">
      <header className="sx-head">
        <div className="eyebrow">{career ? 'Your politician' : 'Your leader'}</div>
        <h2>{career ? 'Who are you before politics?' : `Who is your ${country.titles.headOfGov}?`}</h2>
        <p className="muted">{career ? 'Your background decides your early strengths and weaknesses. Your beliefs decide which party will want you.' : 'Set out who you are and what you believe. The voters, the press and your own party will judge you by it.'}</p>
      </header>

      <div className="sx-you">
        <div className="col" style={{ gap: 16 }}>
          <Panel eyebrow="1" title="Identity">
            <div className="col" style={{ gap: 14 }}>
              <label className="field">
                <span>Name</span>
                <div className="row" style={{ gap: 8 }}>
                  <input className="input" value={p.name} maxLength={40} placeholder="Full name" onChange={(e) => onChange({ name: e.target.value })} />
                  <Button onClick={suggest}>Suggest</Button>
                </div>
              </label>
              <div className="sx-two">
                <div className="col" style={{ gap: 6 }}>
                  <span className="eyebrow">Gender</span>
                  <Segmented
                    value={p.gender}
                    options={[
                      { id: 'woman', label: 'Woman' },
                      { id: 'man', label: 'Man' },
                      { id: 'unspecified', label: 'Not stated' },
                    ]}
                    onChange={(gender) => onChange({ gender })}
                    label="Gender"
                  />
                </div>
                <Slider label="Age" min={ageRange.min} max={ageRange.max} step={1} value={p.age} onChange={(age) => onChange({ age })} format={(v) => String(Math.round(v))} />
              </div>
              {career && (
                <label className="field">
                  <span>Home region</span>
                  <select className="select" value={p.regionId} onChange={(e) => onChange({ regionId: e.target.value })}>
                    {country.regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </Panel>

          <Panel eyebrow="2" title="Background">
            <div className="sx-bgs" role="radiogroup" aria-label="Background">
              {(Object.keys(BACKGROUNDS) as Background[]).map((k) => {
                const b = BACKGROUNDS[k];
                return (
                  <button key={k} type="button" role="radio" aria-checked={p.background === k} className={`sx-card sx-bg ${p.background === k ? 'is-on' : ''}`} onClick={() => onChange({ background: k })}>
                    <strong>{b.label}</strong>
                    <span className="muted sx-bgblurb">{b.blurb}</span>
                    <span className="sx-bgline pos">
                      <Icon name="plus" size={13} />
                      {b.strengths}
                    </span>
                    <span className="sx-bgline neg">
                      <Icon name="minus" size={13} />
                      {b.weaknesses}
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>

        <aside className="sx-you-side">
          <Panel eyebrow="3" title="Core beliefs">
            <div className="col" style={{ gap: 14 }}>
              {BELIEF_KEYS.map((k) => (
                <Bipolar key={k} label={BELIEF_LABELS[k][0]} poles={[BELIEF_LABELS[k][1], BELIEF_LABELS[k][2]]} value={p.beliefs[k]} onChange={(v) => onChange({ beliefs: { ...p.beliefs, [k]: v } })} format={beliefText(k)} />
              ))}
              <hr className="divider" />
              <PartyReadout draft={draft} country={country} mode={mode} />
            </div>
          </Panel>
        </aside>
      </div>

      <StepFoot
        onBack={onBack}
        onNext={onNext}
        canNext={p.name.trim().length >= 3}
        hint={p.name.trim().length < 3 ? <span className="faint">Enter a name to continue</span> : <Tag>{BACKGROUNDS[p.background].label}</Tag>}
      />
    </div>
  );
}
