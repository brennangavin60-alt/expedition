import { useState } from 'react';
import type { Country } from '../../../shared/types';
import { BELIEF_KEYS, BELIEF_LABELS } from '../../../shared/types';
import { HISTORICAL } from '../../data/countries';
import { enrichWorld } from '../../game/enrich';
import { useStore } from '../../game/store';
import { useSettings } from '../../game/settings';
import { DIFFICULTY } from '../../game/systems';
import type { Difficulty } from '../../../shared/types';
import { BACKGROUNDS, newGame } from '../../game/world';
import type { StartMode } from '../../game/state';
import { Flag, PartyChip, PartyLogo } from '../../ui/emblems';
import { Button, Panel, Tag, toast } from '../../ui/kit';
import { CountryStep, systemLine } from './CountryStep';
import { defaultSettings } from './CustomCountry';
import { PathStep, newPartyValid } from './PathStep';
import { PoliticianStep } from './PoliticianStep';
import { StepFoot, freeColours, rankParties, type CustomDraft, type Draft, type Step } from './parts';
import './setup.css';

const MODES: { id: StartMode; title: string; blurb: string; detail: string }[] = [
  { id: 'career', title: 'Career', blurb: 'Start as a nobody.', detail: 'Win a council seat, then parliament. Climb the party, take the leadership and, if you can, the country.' },
  { id: 'quick', title: 'Head of government now', blurb: 'Skip to the top.', detail: 'You already run the country. Budget, coalition partners, an opposition that wants your job.' },
  { id: 'historical', title: 'Historical start', blurb: 'Face a real crisis.', detail: 'Ireland 2008, Britain 1979, Greece 2010, America 2008 or Argentina 2001. See how you compare with history.' },
];

const initialDraft = (): Draft => ({
  mode: null,
  country: null,
  player: {
    name: '',
    gender: 'unspecified',
    age: 34,
    background: 'teacher',
    regionId: '',
    beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 },
  },
  path: 'join',
  newParty: { name: '', short: '', color: '#d9545f', logo: { shape: 'bars', fg: '#ffffff', bg: '#d9545f', initials: '' }, manifesto: '' },
});

function Brand({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const h = size === 'lg' ? [18, 30, 42] : [6, 10, 14];
  return (
    <span className={`sx-brand sx-brand-${size}`}>
      <span className="sx-mark" aria-hidden>
        {h.map((x) => (
          <i key={x} style={{ height: x }} />
        ))}
      </span>
      <span className="sx-word">Mandate</span>
    </span>
  );
}

function Stepper({ steps, current }: { steps: { id: Step; label: string }[]; current: Step }) {
  const idx = steps.findIndex((s) => s.id === current);
  return (
    <ol className="sx-steps" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s.id} className={i < idx ? 'is-done' : i === idx ? 'is-current' : ''} aria-current={i === idx ? 'step' : undefined}>
          <span className="sx-step-bar" />
          <span className="sx-step-label">
            <span className="num">{String(i + 1).padStart(2, '0')}</span> {s.label}
          </span>
        </li>
      ))}
    </ol>
  );
}

function ModeStep({ mode, onPick, onNext }: { mode: StartMode | null; onPick: (m: StartMode) => void; onNext: () => void }) {
  return (
    <div className="sx-stage">
      <section className="sx-hero">
        <Brand size="lg" />
        <h1 className="sx-pitch">Start as a nobody. Take the country.</h1>
        <p className="muted sx-sub">A political career and run-the-country simulator. Win elections, manage your party, then govern, with every decision weighed against real historical precedent.</p>
      </section>
      <div className="sx-modes" role="radiogroup" aria-label="How do you want to start?">
        {MODES.map((m, i) => (
          <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={`sx-card sx-mode ${mode === m.id ? 'is-on' : ''}`} onClick={() => onPick(m.id)}>
            <span className="num faint sx-mode-n">{String(i + 1).padStart(2, '0')}</span>
            <strong>{m.title}</strong>
            <span className="sx-mode-blurb">{m.blurb}</span>
            <span className="muted sx-csum">{m.detail}</span>
          </button>
        ))}
      </div>
      <StepFoot onNext={onNext} canNext={!!mode} hint={<span className="faint">Predictions are ranges based on precedent, never certainties.</span>} />
    </div>
  );
}

export function SetupFlow({ onBackToTitle }: { onBackToTitle?: () => void } = {}) {
  const { theme, setTheme } = useStore();
  const [step, setStep] = useState<Step>('mode');
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [custom, setCustom] = useState<CustomDraft>(() => ({ settings: defaultSettings(), country: null, offline: false }));
  const [starting, setStarting] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => useSettings.getState().difficulty);

  const mode = draft.mode;
  const career = mode === 'career';
  const steps: { id: Step; label: string }[] = [
    { id: 'mode', label: 'Mode' },
    { id: 'country', label: 'Country' },
    { id: 'you', label: 'You' },
    ...(career ? [{ id: 'party' as const, label: 'Party' }] : []),
    { id: 'confirm', label: 'Begin' },
  ];
  const at = steps.findIndex((s) => s.id === step);
  const go = (s: Step) => {
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const next = () => go(steps[Math.min(at + 1, steps.length - 1)].id);
  const back = () => go(steps[Math.max(at - 1, 0)].id);
  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const patchPlayer = (p: Partial<Draft['player']>) => setDraft((d) => ({ ...d, player: { ...d.player, ...p } }));

  const pickMode = (m: StartMode) =>
    setDraft((d) => {
      const isHist = !!d.country && HISTORICAL.some((h) => h.id === d.country!.id);
      const stale = !!d.country && (m === 'historical' ? !isHist : isHist);
      return {
        ...d,
        mode: m,
        country: stale ? null : d.country,
        path: m === 'career' ? d.path : 'join',
        player: { ...d.player, age: m === 'career' ? d.player.age : d.player.age < 40 ? 52 : d.player.age },
      };
    });

  const pickCountry = (c: Country) => {
    const col = freeColours(c.parties)[0];
    setDraft((d) => ({
      ...d,
      country: c,
      partyId: undefined,
      player: { ...d.player, regionId: c.regions[0]?.id ?? '' },
      newParty: { ...d.newParty, color: col, logo: { ...d.newParty.logo, bg: col } },
    }));
  };

  const begin = () => {
    if (!draft.country || !mode) return;
    setStarting(true);
    try {
      const country = draft.country;
      const regionId = country.regions.some((r) => r.id === draft.player.regionId) ? draft.player.regionId : country.regions[0].id;
      const best = rankParties(draft.player.beliefs, country.parties)[0]?.party.id;
      const np = draft.newParty;
      const game = newGame({
        country,
        mode,
        player: { ...draft.player, name: draft.player.name.trim(), regionId },
        path: career ? draft.path : 'join',
        partyId: career && draft.path === 'join' ? draft.partyId ?? best : undefined,
        newParty: career && draft.path === 'found' ? { name: np.name.trim(), short: np.short, color: np.color, logo: { ...np.logo, initials: np.logo.initials || np.short.slice(0, 3) }, manifesto: np.manifesto.trim() } : undefined,
      });
      const st = useSettings.getState();
      game.difficulty = difficulty;
      game.tutorial = { done: st.tutorialDone || !st.tutorial, step: 0 };
      st.set({ difficulty });
      useStore.getState().start(game);
      void enrichWorld();
    } catch (e) {
      console.error(e);
      toast('Could not start the game. Try a different setup.', 'error');
      setStarting(false);
    }
  };

  return (
    <div className="sx">
      <header className="sx-top">
        {step === 'mode' ? onBackToTitle ? <Button variant="ghost" size="sm" icon="back" onClick={onBackToTitle}>Title screen</Button> : <span /> : <Brand />}
        {step !== 'mode' && <Stepper steps={steps} current={step} />}
        <Button variant="ghost" size="sm" icon={theme === 'dark' ? 'sun' : 'moon'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" />
      </header>
      <main className="sx-main">
        {step === 'mode' && <ModeStep mode={mode} onPick={pickMode} onNext={next} />}
        {step === 'country' && mode && (
          <CountryStep
            mode={mode}
            country={draft.country}
            onPick={pickCountry}
            custom={custom}
            onCustom={setCustom}
            onBack={back}
            onNext={(c) => {
              if (c) pickCountry(c);
              next();
            }}
          />
        )}
        {step === 'you' && mode && draft.country && <PoliticianStep draft={draft} country={draft.country} mode={mode} onChange={patchPlayer} onBack={back} onNext={next} />}
        {step === 'party' && draft.country && <PathStep draft={draft} country={draft.country} onChange={patch} onBack={back} onNext={next} />}
        {step === 'confirm' && mode && draft.country && <Confirm draft={draft} country={draft.country} mode={mode} onBack={back} onBegin={begin} starting={starting} difficulty={difficulty} onDifficulty={setDifficulty} />}
      </main>
    </div>
  );
}

function Confirm({ draft, country, mode, onBack, onBegin, starting, difficulty, onDifficulty }: { draft: Draft; country: Country; mode: StartMode; onBack: () => void; onBegin: () => void; starting: boolean; difficulty: Difficulty; onDifficulty: (d: Difficulty) => void }) {
  const p = draft.player;
  const career = mode === 'career';
  const founding = career && draft.path === 'found';
  const best = rankParties(p.beliefs, country.parties)[0]?.party;
  const joined = country.parties.find((x) => x.id === (draft.partyId ?? best?.id));
  const governing = country.parties.find((x) => x.id === country.governingPartyId);
  const region = country.regions.find((r) => r.id === p.regionId) ?? country.regions[0];
  const np = draft.newParty;
  const party = founding ? { name: np.name.trim(), short: np.short, color: np.color } : career ? joined : governing;
  const problem = founding ? newPartyValid(np, country) : null;

  return (
    <div className="sx-stage">
      <header className="sx-head">
        <div className="eyebrow">Ready</div>
        <h2>{career ? 'Your first day in politics' : `Your first day as ${country.titles.headOfGov}`}</h2>
        <p className="muted">{career ? `You begin as ${founding ? 'the founder of a new party' : `a local member of ${party?.name ?? 'your party'}`}. The AI will name the people around you while the game loads.` : 'The AI will name the people around you while the game loads.'}</p>
      </header>

      <div className="sx-sum">
        <Panel eyebrow="Country" pad>
          <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
            <Flag spec={country.flag} width={56} />
            <div className="col" style={{ gap: 4 }}>
              <div className="sx-cname">
                {country.name}
                {mode === 'historical' && <span className="num faint"> {country.startYear}</span>}
              </div>
              <div className="faint sx-csys">
                {systemLine(country)} · {country.seats} seats
              </div>
              <p className="muted sx-csum">{country.summary}</p>
              <div className="row wrap" style={{ gap: 4 }}>
                <Tag tone="accent">{MODES.find((m) => m.id === mode)?.title}</Tag>
                {country.tags.slice(0, 3).map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}
              </div>
              {mode === 'historical' && <p className="faint sx-note">At the end you will see how your results compare with what actually happened.</p>}
            </div>
          </div>
        </Panel>

        <Panel eyebrow="You" pad>
          <div className="col" style={{ gap: 6 }}>
            <div className="sx-cname">{p.name.trim()}</div>
            <div className="faint sx-csys">
              {BACKGROUNDS[p.background].label}, age <span className="num">{p.age}</span>
              {career ? `, from ${region.name}` : ''}
            </div>
            <div className="sx-beliefs">
              {BELIEF_KEYS.map((k) => {
                const v = p.beliefs[k];
                return (
                  <div key={k} className="sx-belief">
                    <span className="faint">{BELIEF_LABELS[k][0]}</span>
                    <span>{Math.abs(v) < 8 ? 'Centre' : BELIEF_LABELS[k][v < 0 ? 1 : 2]}</span>
                    <span className="num faint">{v > 0 ? '+' : ''}{v}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </Panel>

        <Panel eyebrow={founding ? 'Your new party' : career ? 'Your party' : 'You lead'} pad>
          {party && (
            <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
              {founding && <PartyLogo spec={{ ...np.logo, initials: np.logo.initials || np.short.slice(0, 3) }} size={56} />}
              <div className="col" style={{ gap: 6 }}>
                <PartyChip color={party.color} short={party.short} />
                <div className="sx-cname">{party.name}</div>
                <p className="muted sx-csum">
                  {founding ? np.manifesto : joined && career ? joined.blurb : governing?.blurb}
                </p>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <Panel eyebrow="How hard" title="Difficulty" pad>
        <div className="sx-diffs" role="radiogroup" aria-label="Difficulty">
          {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={difficulty === d} className={`sx-card sx-card-sm ${difficulty === d ? 'is-on' : ''}`} onClick={() => onDifficulty(d)}>
              <strong>{DIFFICULTY[d].label}</strong>
              <span className="muted">{DIFFICULTY[d].blurb}</span>
            </button>
          ))}
        </div>
      </Panel>

      <StepFoot
        onBack={onBack}
        onNext={onBegin}
        nextLabel={career ? 'Begin career' : `Become ${country.titles.headOfGov}`}
        canNext={!problem && p.name.trim().length >= 3}
        loading={starting}
      />
    </div>
  );
}
