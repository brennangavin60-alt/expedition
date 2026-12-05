import { useState } from 'react';
import type { EconomyType, FlagLayout, IndicatorKey } from '../../../shared/types';
import { INDICATOR_KEYS, INDICATOR_META } from '../../../shared/types';
import { ECONOMY_LABELS, formatPop, generateCustomCountry, type CustomSettings } from '../../game/custom';
import { Button, Panel, Slider, Tag, WorkingSteps } from '../../ui/kit';
import { Flag, PartyChip } from '../../ui/emblems';
import type { Country } from '../../../shared/types';
import { FLAG_PALETTE, Bipolar, Segmented, Swatches, type CustomDraft } from './parts';

const LAYOUTS: { id: FlagLayout; label: string }[] = [
  { id: 'v3', label: 'Vertical bands' },
  { id: 'h3', label: 'Horizontal bands' },
  { id: 'h2', label: 'Two bands' },
  { id: 'nordic', label: 'Nordic cross' },
  { id: 'cross', label: 'Cross' },
  { id: 'disc', label: 'Disc' },
  { id: 'canton', label: 'Canton' },
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'union', label: 'Union' },
  { id: 'stars', label: 'Stars' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'plain', label: 'Plain' },
];

const EMBLEMS = ['none', 'star', 'disc', 'ring', 'bar', 'sun'] as const;

const RANGES: Record<IndicatorKey, { min: number; max: number; step: number; unit: string }> = {
  gdp_growth: { min: -8, max: 10, step: 0.1, unit: '%' },
  unemployment: { min: 1, max: 30, step: 0.1, unit: '%' },
  inflation: { min: -1, max: 25, step: 0.1, unit: '%' },
  debt_to_gdp: { min: 5, max: 250, step: 1, unit: '% GDP' },
  deficit: { min: -6, max: 15, step: 0.1, unit: '% GDP' },
  house_prices: { min: -20, max: 25, step: 0.1, unit: '% y/y' },
  emigration: { min: -10, max: 20, step: 0.1, unit: ' per 1,000' },
  gini: { min: 20, max: 60, step: 0.1, unit: '' },
};

const PRESETS: { id: string; label: string; v: CustomSettings['baseline'] }[] = [
  { id: 'steady', label: 'Steady', v: { gdp_growth: 2.0, unemployment: 6.0, inflation: 2.5, debt_to_gdp: 70, deficit: 3, house_prices: 4, emigration: 1, gini: 32 } },
  { id: 'crisis', label: 'Crisis', v: { gdp_growth: -2.5, unemployment: 12, inflation: 7.5, debt_to_gdp: 120, deficit: 7, house_prices: -6, emigration: 8, gini: 38 } },
  { id: 'boom', label: 'Boom', v: { gdp_growth: 5.5, unemployment: 3.5, inflation: 3.0, debt_to_gdp: 40, deficit: -1.5, house_prices: 9, emigration: -3, gini: 30 } },
];

export function defaultSettings(): CustomSettings {
  return {
    name: '',
    flag: { layout: 'v3', colors: ['#1f5fa8', '#ffffff', '#c8102e'], emblem: 'none', emblemColor: '#f5b700' },
    population: 8,
    economy: 'services',
    baseline: { ...PRESETS[0].v },
    system: 'parliamentary',
    electoral: 'pr',
    seats: 150,
    publicLean: 0,
  };
}

const popFromLog = (v: number) => {
  const p = 10 ** v;
  return p < 10 ? Math.round(p * 10) / 10 : Math.round(p);
};

const leanText = (v: number) => (Math.abs(v) < 8 ? 'Centre' : `${v < 0 ? 'Left' : 'Right'} ${Math.abs(v)}`);

export function CustomCountry({ draft, onDraft, onUse }: { draft: CustomDraft; onDraft: (d: CustomDraft) => void; onUse: (c: Country) => void }) {
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'form' | 'review'>(draft.country ? 'review' : 'form');
  const s = draft.settings;
  const set = (patch: Partial<CustomSettings>) => onDraft({ ...draft, settings: { ...s, ...patch }, country: null });
  const setFlag = (patch: Partial<CustomSettings['flag']>) => set({ flag: { ...s.flag, ...patch } });
  const setColour = (i: number, c: string) => {
    const colors = [...s.flag.colors];
    colors[i] = c;
    setFlag({ colors });
  };

  const generate = async () => {
    setBusy(true);
    const { country, offline } = await generateCustomCountry(s);
    setBusy(false);
    onDraft({ ...draft, country, offline });
    setView('review');
  };

  if (busy) {
    return (
      <Panel eyebrow="Writing your country" title={s.name}>
        <WorkingSteps steps={['Reading your settings', 'Writing the national backstory', 'Founding the political parties', 'Naming the key politicians']} interval={3200} />
      </Panel>
    );
  }

  if (view === 'review' && draft.country) {
    const c = draft.country;
    const gov = c.parties.find((p) => p.id === c.governingPartyId);
    return (
      <div className="col" style={{ gap: 16 }}>
        <Panel
          eyebrow="Your country"
          title={
            <span className="row" style={{ gap: 10 }}>
              <Flag spec={c.flag} width={36} />
              {c.name}
            </span>
          }
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setView('form')}>
                Edit settings
              </Button>
              <Button size="sm" onClick={generate}>
                Regenerate
              </Button>
            </>
          }
        >
          <div className="col" style={{ gap: 12 }}>
            <p className="muted">{c.summary}</p>
            <div className="row wrap" style={{ gap: 6 }}>
              {c.tags.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
              <Tag>{c.system}</Tag>
              <Tag>{c.electoral === 'pr' ? 'proportional' : 'first-past-the-post'}</Tag>
              <Tag>
                <span className="num">{c.seats}</span> seats
              </Tag>
            </div>
            <p className="sx-backstory">{c.backstory}</p>
            {draft.offline && <p className="faint sx-note">The AI could not be reached, so this country was written offline. Regenerate later for a richer version.</p>}
          </div>
        </Panel>
        <Panel eyebrow="Existing parties" title={gov ? `${gov.name} governs` : undefined} pad={false}>
          <ul className="sx-parties">
            {[...c.parties]
              .sort((a, b) => b.share - a.share)
              .map((p) => (
                <li key={p.id}>
                  <PartyChip color={p.color} short={p.short} />
                  <div className="grow">
                    <div className="sx-pname">{p.name}</div>
                    <div className="faint sx-pblurb">{p.blurb}</div>
                  </div>
                  <div className="sx-pnums">
                    <span className="num">{p.share.toFixed(1)}%</span>
                    <span className="num faint">{p.seats} seats</span>
                  </div>
                </li>
              ))}
          </ul>
        </Panel>
        <div className="sx-regions">
          <span className="eyebrow">Regions</span>
          <span className="muted">{c.regions.map((r) => r.name).join(', ')}</span>
        </div>
        <div>
          <Button variant="primary" size="lg" iconRight="chevron" onClick={() => onUse(c)}>
            Use this country
          </Button>
        </div>
      </div>
    );
  }

  const nameOk = s.name.trim().length >= 2;
  return (
    <div className="sx-custom">
      <div className="col" style={{ gap: 16 }}>
        <Panel eyebrow="1" title="Name and flag">
          <div className="col" style={{ gap: 16 }}>
            <label className="field">
              <span>Country name</span>
              <input className="input" value={s.name} maxLength={32} placeholder="e.g. Valdoria" onChange={(e) => set({ name: e.target.value })} />
            </label>
            <div className="sx-flagbuilder">
              <div className="sx-flagprev">
                <Flag spec={{ ...s.flag, emblem: s.flag.emblem === 'none' ? undefined : s.flag.emblem }} width={140} />
              </div>
              <div className="sx-layouts" role="radiogroup" aria-label="Flag layout">
                {LAYOUTS.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={s.flag.layout === l.id} className={`sx-layout ${s.flag.layout === l.id ? 'is-on' : ''}`} onClick={() => setFlag({ layout: l.id })}>
                    <Flag spec={{ layout: l.id, colors: s.flag.colors }} width={48} />
                    <span>{l.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="sx-colours">
              {[0, 1, 2].map((i) => (
                <div key={i} className="col" style={{ gap: 4 }}>
                  <span className="eyebrow">Colour {i + 1}</span>
                  <Swatches value={s.flag.colors[i] ?? '#888888'} palette={FLAG_PALETTE} onChange={(c) => setColour(i, c)} label={`Flag colour ${i + 1}`} />
                </div>
              ))}
              <div className="col" style={{ gap: 4 }}>
                <span className="eyebrow">Emblem</span>
                <Segmented value={s.flag.emblem ?? 'none'} options={EMBLEMS.map((e) => ({ id: e, label: e === 'none' ? 'None' : e[0].toUpperCase() + e.slice(1) }))} onChange={(emblem) => setFlag({ emblem })} label="Emblem" />
                {(s.flag.emblem ?? 'none') !== 'none' && <Swatches value={s.flag.emblemColor ?? '#f5b700'} palette={FLAG_PALETTE} onChange={(c) => setFlag({ emblemColor: c })} label="Emblem colour" />}
              </div>
            </div>
          </div>
        </Panel>

        <Panel eyebrow="2" title="Economy">
          <div className="col" style={{ gap: 16 }}>
            <Slider
              label="Population"
              min={-0.3}
              max={2.5}
              step={0.01}
              value={Math.log10(s.population)}
              onChange={(v) => set({ population: popFromLog(v) })}
              format={(v) => formatPop(popFromLog(v))}
            />
            <div className="sx-econ" role="radiogroup" aria-label="Economy type">
              {(Object.keys(ECONOMY_LABELS) as EconomyType[]).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={s.economy === k} className={`sx-card sx-card-sm ${s.economy === k ? 'is-on' : ''}`} onClick={() => set({ economy: k })}>
                  <strong>{ECONOMY_LABELS[k].label}</strong>
                  <span className="faint">{ECONOMY_LABELS[k].blurb}</span>
                </button>
              ))}
            </div>
          </div>
        </Panel>

        <Panel
          eyebrow="3"
          title="Starting position"
          actions={
            <div className="row" style={{ gap: 4 }}>
              {PRESETS.map((p) => (
                <Button key={p.id} size="sm" variant="ghost" onClick={() => set({ baseline: { ...p.v } })}>
                  {p.label}
                </Button>
              ))}
            </div>
          }
        >
          <div className="sx-sliders">
            {INDICATOR_KEYS.map((k) => {
              const r = RANGES[k];
              const m = INDICATOR_META[k];
              return (
                <Slider
                  key={k}
                  label={m.label}
                  min={r.min}
                  max={r.max}
                  step={r.step}
                  value={s.baseline[k]}
                  onChange={(v) => set({ baseline: { ...s.baseline, [k]: v } })}
                  format={(v) => `${v.toFixed(m.decimals)}${r.unit}`}
                  hint={m.description}
                />
              );
            })}
          </div>
        </Panel>

        <Panel eyebrow="4" title="Politics">
          <div className="col" style={{ gap: 16 }}>
            <div className="sx-two">
              <div className="col" style={{ gap: 6 }}>
                <span className="eyebrow">System</span>
                <Segmented value={s.system} options={[{ id: 'parliamentary', label: 'Parliamentary' }, { id: 'presidential', label: 'Presidential' }]} onChange={(system) => set({ system })} label="System" />
              </div>
              <div className="col" style={{ gap: 6 }}>
                <span className="eyebrow">Elections</span>
                <Segmented value={s.electoral} options={[{ id: 'pr', label: 'Proportional' }, { id: 'fptp', label: 'First-past-the-post' }]} onChange={(electoral) => set({ electoral })} label="Electoral system" />
              </div>
            </div>
            <Slider label="Legislature seats" min={50} max={650} step={1} value={s.seats} onChange={(v) => set({ seats: v })} format={(v) => String(Math.round(v))} />
            <Bipolar label="Where the public leans" poles={['Left', 'Right']} value={s.publicLean} onChange={(v) => set({ publicLean: v })} format={leanText} />
          </div>
        </Panel>
      </div>

      <aside className="sx-custom-side">
        <Panel eyebrow="Preview">
          <div className="col" style={{ gap: 12 }}>
            <div className="row" style={{ gap: 10 }}>
              <Flag spec={{ ...s.flag, emblem: s.flag.emblem === 'none' ? undefined : s.flag.emblem }} width={48} />
              <strong>{s.name.trim() || 'Unnamed country'}</strong>
            </div>
            <p className="muted sx-note">
              {formatPop(s.population)}, {ECONOMY_LABELS[s.economy].label.toLowerCase()} economy, {s.system} with {s.electoral === 'pr' ? 'proportional representation' : 'first-past-the-post'}. The AI will write the national backstory, the existing parties and their leaders around these numbers.
            </p>
            <Button variant="primary" size="lg" disabled={!nameOk} onClick={generate}>
              Generate country
            </Button>
            {!nameOk && <p className="faint sx-note">Give the country a name to continue.</p>}
            {draft.country && (
              <Button variant="ghost" onClick={() => setView('review')}>
                Back to generated version
              </Button>
            )}
          </div>
        </Panel>
      </aside>
    </div>
  );
}
