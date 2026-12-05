import { useMemo, useState } from 'react';
import type { Country, IndicatorKey } from '../../../shared/types';
import { INDICATOR_META } from '../../../shared/types';
import { ALL_TAGS, COUNTRIES, HISTORICAL } from '../../data/countries';
import { formatPop } from '../../game/custom';
import type { StartMode } from '../../game/state';
import { Flag } from '../../ui/emblems';
import { Icon } from '../../ui/Icon';
import { Tabs, Tag } from '../../ui/kit';
import { CustomCountry } from './CustomCountry';
import { StepFoot, fmt, type CustomDraft } from './parts';

const STATS: { key: IndicatorKey; label: string }[] = [
  { key: 'gdp_growth', label: 'GDP growth' },
  { key: 'unemployment', label: 'Unemployment' },
  { key: 'inflation', label: 'Inflation' },
  { key: 'debt_to_gdp', label: 'Debt / GDP' },
];

type Sort = 'name' | 'population' | 'gdp_growth' | 'unemployment' | 'inflation' | 'debt_to_gdp';
const SORTS: { id: Sort; label: string }[] = [
  { id: 'name', label: 'Name' },
  { id: 'population', label: 'Population' },
  { id: 'gdp_growth', label: 'GDP growth' },
  { id: 'unemployment', label: 'Unemployment' },
  { id: 'inflation', label: 'Inflation' },
  { id: 'debt_to_gdp', label: 'Debt to GDP' },
];

export function Stats({ c }: { c: Country }) {
  return (
    <dl className="sx-stats">
      {STATS.map((s) => (
        <div key={s.key}>
          <dt className="eyebrow">{s.label}</dt>
          <dd className="num">{fmt(c.baseline[s.key], INDICATOR_META[s.key].decimals, '%')}</dd>
        </div>
      ))}
    </dl>
  );
}

export const systemLine = (c: Country) => `${c.system === 'parliamentary' ? 'Parliamentary' : 'Presidential'}, ${c.electoral === 'pr' ? 'proportional' : 'first-past-the-post'}`;

function CountryCard({ c, selected, onPick }: { c: Country; selected: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`sx-card sx-country ${selected ? 'is-on' : ''}`} aria-pressed={selected} onClick={onPick}>
      <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
        <Flag spec={c.flag} width={44} />
        <div className="grow">
          <div className="sx-cname">{c.name}</div>
          <div className="faint sx-csys">
            {systemLine(c)} · {c.titles.headOfGov}
          </div>
        </div>
        {selected && <Icon name="check" size={18} className="accent" />}
      </div>
      <p className="muted sx-csum">{c.summary}</p>
      <div className="row wrap" style={{ gap: 4 }}>
        {c.tags.map((t) => (
          <Tag key={t}>{t}</Tag>
        ))}
      </div>
      <Stats c={c} />
    </button>
  );
}

function HistoricalCard({ c, selected, onPick }: { c: Country; selected: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`sx-card sx-hist ${selected ? 'is-on' : ''}`} aria-pressed={selected} onClick={onPick}>
      <div className="sx-hist-year num">{c.startYear}</div>
      <div className="col sx-hist-body" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 10 }}>
          <Flag spec={c.flag} width={40} />
          <div className="grow">
            <div className="sx-cname">{c.name}</div>
            <div className="faint sx-csys">
              {systemLine(c)} · {c.titles.headOfGov}, {formatPop(c.population)} people
            </div>
          </div>
          {selected && <Icon name="check" size={18} className="accent" />}
        </div>
        <p className="sx-hist-sum">{c.summary}</p>
        <div className="row wrap" style={{ gap: 4 }}>
          {c.tags.map((t) => (
            <Tag key={t}>{t}</Tag>
          ))}
        </div>
        <Stats c={c} />
        <p className="faint sx-note row" style={{ gap: 6 }}>
          <Icon name="scales" size={14} />
          You will be compared with what actually happened.
        </p>
      </div>
    </button>
  );
}

function Browser({ country, onPick }: { country: Country | null; onPick: (c: Country) => void }) {
  const [q, setQ] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>('name');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = COUNTRIES.filter((c) => (!needle || `${c.name} ${c.summary} ${c.tags.join(' ')}`.toLowerCase().includes(needle)) && (!tags.length || tags.some((t) => c.tags.includes(t))));
    out = [...out].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'population') return b.population - a.population;
      return b.baseline[sort] - a.baseline[sort];
    });
    return out;
  }, [q, tags, sort]);

  const used = new Set(COUNTRIES.flatMap((c) => c.tags));
  const toggle = (t: string) => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="sx-tools">
        <label className="sx-search">
          <Icon name="pin" size={16} />
          <input className="input" type="search" placeholder="Search by country or situation" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search countries" />
        </label>
        <label className="sx-sort">
          <span className="eyebrow">Sort</span>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="sx-chips" role="group" aria-label="Filter by situation">
        {ALL_TAGS.filter((t) => used.has(t)).map((t) => (
          <button key={t} type="button" className={`sx-chip ${tags.includes(t) ? 'is-on' : ''}`} aria-pressed={tags.includes(t)} onClick={() => toggle(t)}>
            {t}
          </button>
        ))}
        {tags.length > 0 && (
          <button type="button" className="sx-chip sx-chip-clear" onClick={() => setTags([])}>
            Clear
          </button>
        )}
      </div>
      <div className="faint sx-count">
        <span className="num">{list.length}</span> of <span className="num">{COUNTRIES.length}</span> countries
        {tags.length > 1 ? ', matching any selected situation' : ''}
      </div>
      {list.length ? (
        <div className="sx-grid">
          {list.map((c) => (
            <CountryCard key={c.id} c={c} selected={country?.id === c.id} onPick={() => onPick(c)} />
          ))}
        </div>
      ) : (
        <div className="empty">No country matches those filters.</div>
      )}
      <p className="faint sx-note">Baselines are approximate, drawn from World Bank, IMF and OECD figures. Selecting a country does not commit you to it.</p>
    </div>
  );
}

export function CountryStep({ mode, country, onPick, custom, onCustom, onBack, onNext }: { mode: StartMode; country: Country | null; onPick: (c: Country) => void; custom: CustomDraft; onCustom: (d: CustomDraft) => void; onBack: () => void; onNext: (c?: Country) => void }) {
  const [tab, setTab] = useState<'real' | 'custom'>(country?.custom ? 'custom' : 'real');
  const historical = mode === 'historical';
  const chosen = country && (historical ? HISTORICAL.some((h) => h.id === country.id) : true) ? country : null;

  return (
    <div className="sx-stage sx-wide">
      <header className="sx-head">
        <div className="eyebrow">{historical ? 'Historical start' : 'Choose a country'}</div>
        <h2>{historical ? 'Pick a moment in history' : 'Where will you stand for office?'}</h2>
        <p className="muted">{historical ? 'Each scenario starts at a real turning point. Play it your way, then see how your results compare with what actually happened.' : 'Browse real countries by the state they are in now, or build your own.'}</p>
      </header>

      {historical ? (
        <div className="sx-hist-grid">
          {HISTORICAL.map((c) => (
            <HistoricalCard key={c.id} c={c} selected={chosen?.id === c.id} onPick={() => onPick(c)} />
          ))}
        </div>
      ) : (
        <>
          <Tabs
            tabs={[
              { id: 'real' as const, label: 'Real countries' },
              { id: 'custom' as const, label: 'Create your own' },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'real' ? <Browser country={chosen} onPick={onPick} /> : <CustomCountry draft={custom} onDraft={onCustom} onUse={(c) => onNext(c)} />}
        </>
      )}

      <StepFoot
        onBack={onBack}
        onNext={() => onNext()}
        canNext={!!chosen && (historical || tab === 'real' || !!chosen.custom)}
        hint={
          chosen ? (
            <span className="row" style={{ gap: 8 }}>
              <Flag spec={chosen.flag} width={24} />
              <strong>{chosen.name}</strong>
              {historical && <span className="num faint">{chosen.startYear}</span>}
            </span>
          ) : (
            <span className="faint">Select a country to continue</span>
          )
        }
      />
    </div>
  );
}
