import type { Budget, Country, EconomyType, ElectoralSystem, FlagSpec, GovSystem, Indicators, Party, Region, Titles } from '../../shared/types';
import { ALL_TAGS } from '../data/countries';
import { clamp, makeRng, hashString } from '../engine/rng';
import { api, withFallback } from './api';

export interface CustomSettings {
  name: string;
  flag: FlagSpec;
  /** millions */
  population: number;
  economy: EconomyType;
  baseline: Indicators;
  system: GovSystem;
  electoral: ElectoralSystem;
  seats: number;
  /** -100 left, +100 right */
  publicLean: number;
}

export const ECONOMY_LABELS: Record<EconomyType, { label: string; blurb: string }> = {
  industrial: { label: 'Industrial', blurb: 'Factories, exports and organised labour' },
  services: { label: 'Services', blurb: 'Finance, retail, public administration' },
  agricultural: { label: 'Agricultural', blurb: 'Farming, food processing and a strong rural vote' },
  resource: { label: 'Resource-rich', blurb: 'Oil, gas or minerals fund the state, and distort it' },
  tech: { label: 'Tech hub', blurb: 'Software, pharma and footloose multinationals' },
};

/** GDP per head, USD thousands, by economy type */
const GDP_PER_HEAD: Record<EconomyType, number> = { tech: 62, services: 46, industrial: 32, resource: 26, agricultural: 11 };
const TREND_GROWTH: Record<EconomyType, number> = { tech: 3.0, services: 2.2, industrial: 2.0, resource: 2.4, agricultural: 2.0 };

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const HEX = /^#[0-9a-f]{6}$/i;
const FALLBACK_COLORS = ['#d9545f', '#5b8dd6', '#2f9e5b', '#e8883a', '#c9a24a', '#0a8ea0', '#8a5a3c', '#9a9a9a'];

const rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const colorDistance = (a: string, b: string) => {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
};

/** Largest-remainder allocation so seats sum to exactly `total`. */
export function normaliseSeats<T extends { share: number; seats: number }>(items: T[], total: number, exponent = 1): T[] {
  const weights = items.map((p) => Math.pow(Math.max(p.share, 0.01), exponent));
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (w / sum) * total);
  const floors = raw.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, rem: r - floors[i] })).sort((a, b) => b.rem - a.rem);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) floors[order[k].i]++;
  return items.map((p, i) => ({ ...p, seats: floors[i] }));
}

function normaliseShares<T extends { share: number }>(items: T[]): T[] {
  const sum = items.reduce((a, b) => a + Math.max(b.share, 0.1), 0);
  return items.map((p) => ({ ...p, share: Math.round((Math.max(p.share, 0.1) / sum) * 1000) / 10 }));
}

export function defaultTitles(system: GovSystem): Titles {
  if (system === 'presidential') {
    return {
      legislature: 'National Assembly',
      legislatureShort: 'the Assembly',
      member: 'Deputy',
      memberLong: 'Member of the National Assembly',
      headOfGov: 'President',
      financeMinister: 'Treasury Secretary',
      questions: 'Presidential press conference',
      council: 'regional council',
      councillor: 'councillor',
      oppositionLeader: 'Opposition Leader',
      cabinet: 'Cabinet',
      minister: 'Secretary',
      constituency: 'district',
    };
  }
  return {
    legislature: 'Parliament',
    legislatureShort: 'Parliament',
    member: 'MP',
    memberLong: 'Member of Parliament',
    headOfGov: 'Prime Minister',
    financeMinister: 'Minister for Finance',
    questions: "Prime Minister's Questions",
    council: 'regional council',
    councillor: 'councillor',
    oppositionLeader: 'Leader of the Opposition',
    cabinet: 'Cabinet',
    minister: 'Minister',
    constituency: 'constituency',
  };
}

function mechanics(s: CustomSettings): Pick<Country, 'budget' | 'revenue' | 'trendGrowth' | 'naturalUnemployment' | 'interestRate' | 'gdpBn'> {
  const lean = s.publicLean / 100;
  const left = -lean; // positive when the public leans left
  const b: Budget = {
    taxes: {
      income_tax: Math.round(clamp(38 + left * 8 + (s.economy === 'resource' ? -8 : 0), 20, 55)),
      corporate_tax: Math.round(clamp(22 - lean * 6 - (s.economy === 'tech' ? 6 : 0), 9, 35)),
      vat: Math.round(clamp(18 + left * 3 + (s.economy === 'resource' ? -4 : 0), 5, 27)),
    },
    spending: {
      health: round1(clamp(5.2 + left * 1.2, 3, 8)),
      education: round1(clamp(4.0 + left * 0.6, 2.5, 6)),
      housing: round1(clamp(1.0 + left * 0.5, 0.3, 2.5)),
      defence: round1(clamp(1.3 + lean * 0.5, 0.5, 3)),
      welfare: round1(clamp(8.5 + left * 3, 4, 14)),
      infrastructure: round1(clamp(3.0 + (s.economy === 'resource' ? 1 : 0), 1.5, 5)),
      climate: round1(clamp(0.6 + left * 0.4, 0.1, 1.5)),
    },
  };
  const programmes = Object.values(b.spending).reduce((a, v) => a + v, 0);
  const interestRate = round1(clamp(2 + Math.max(0, s.baseline.debt_to_gdp - 60) * 0.03 + Math.max(0, s.baseline.inflation - 3) * 0.2, 1.5, 9));
  const interest = (s.baseline.debt_to_gdp * interestRate) / 100;
  const other = 9;
  const revenue = Math.round(clamp(other + programmes + interest - s.baseline.deficit, 20, 52));
  return {
    budget: b,
    revenue,
    interestRate,
    trendGrowth: TREND_GROWTH[s.economy],
    naturalUnemployment: s.baseline.unemployment < 5 ? 4.5 : 5.5,
    gdpBn: Math.round(s.population * GDP_PER_HEAD[s.economy]),
  };
}

const demonymFor = (name: string) => {
  const w = name.trim().split(' ').pop() ?? name;
  return /[aeiou]$/i.test(w) ? `${w}n` : `${w}ian`;
};

const round1 = (v: number) => Math.round(v * 10) / 10;

function deriveTags(s: CustomSettings): string[] {
  const b = s.baseline;
  const out: string[] = [];
  if (b.debt_to_gdp > 95) out.push('debt crisis');
  if (b.gdp_growth > 4) out.push('booming economy');
  if (b.gdp_growth < 1) out.push('low growth');
  if (b.unemployment > 10) out.push('high unemployment');
  if (b.inflation > 6) out.push('high inflation');
  if (b.house_prices > 8) out.push('housing crisis');
  if (b.emigration > 5) out.push('high emigration');
  if (b.deficit < -1) out.push('budget surplus');
  if (s.economy === 'resource') out.push('resource-rich');
  if (s.economy === 'tech' && b.gdp_growth > 3) out.push('export powerhouse');
  if (!out.length) out.push('post-recession');
  return out.slice(0, 4);
}

interface Generated {
  demonym: string;
  backstory: string;
  summary: string;
  tags: string[];
  regions: Region[];
  parties: Party[];
  governingPartyId: string;
  titles: Titles;
}

function offlineGenerated(s: CustomSettings): Generated {
  const rng = makeRng(hashString(s.name), 'custom');
  const lean = s.publicLean;
  const base: Omit<Party, 'share' | 'seats'>[] = [
    { id: 'workers-alliance', name: "Workers' Alliance", short: 'WA', color: '#d9545f', econ: -62, social: -35, blurb: 'Union-backed party of public services, higher taxes on wealth and secure jobs.' },
    { id: 'civic-reform', name: 'Civic Reform Party', short: 'CRP', color: '#5cb85c', econ: -22, social: -55, blurb: 'Urban, progressive and pro-environment, strongest among graduates and renters.' },
    { id: 'national-union', name: 'National Union', short: 'NU', color: '#5b8dd6', econ: 18, social: 20, blurb: 'Cautious centrist party of government with deep roots in local politics.' },
    { id: 'liberty-party', name: 'Liberty Party', short: 'LIB', color: '#e8883a', econ: 68, social: 5, blurb: 'Free-market party of business owners, low taxes and smaller government.' },
    { id: 'heartland-front', name: 'Heartland Front', short: 'HF', color: '#c9a24a', econ: -8, social: 62, blurb: 'Socially conservative and sceptical of change, strong in small towns and the countryside.' },
  ];
  const weighted = base.map((p) => {
    const dist = Math.hypot((p.econ - lean) / 1.2, (p.social - lean * 0.4) / 2);
    const w = Math.exp(-Math.pow(dist / 55, 2)) + 0.12 + rng.range(0, 0.1);
    return { ...p, share: w, seats: 0 };
  });
  const shares = normaliseShares(weighted);
  const seats = normaliseSeats(shares, s.seats, s.electoral === 'fptp' ? 1.35 : 1);
  const parties: Party[] = seats.map((p) => ({ ...p, share: p.share }));
  const governing = [...parties].sort((a, b) => b.seats - a.seats)[0];

  const compass: [string, number, number, number][] = [
    ['Capital District', 0.27, -0.25, 1],
    ['Northern Province', 0.17, 0.1, 0.4],
    ['Southern Coast', 0.16, -0.05, 0.6],
    ['Eastern Valleys', 0.14, 0.05, 0.35],
    ['Western Highlands', 0.12, 0.2, 0.2],
    ['Central Plains', 0.14, 0.15, 0.3],
  ];
  const regions: Region[] = compass.map(([name, pop, l, urban]) => ({ id: slug(name), name, pop, lean: l, urban }));

  const b = s.baseline;
  const state =
    b.debt_to_gdp > 95 ? 'is wrestling with a heavy public debt' : b.inflation > 6 ? 'is fighting a bout of rising prices' : b.gdp_growth > 4 ? 'is enjoying an unusually strong run of growth' : b.unemployment > 10 ? 'has too few jobs to go round' : 'is muddling through an uneven recovery';
  const sector = ECONOMY_LABELS[s.economy].label.toLowerCase();
  const backstory = `${s.name} is a ${s.population < 3 ? 'small' : s.population > 40 ? 'large' : 'mid-sized'} ${sector} economy of ${formatPop(s.population)} people. Its politics have long been a contest between the ${parties[0].name} and the ${parties[2].name}, with ${s.electoral === 'pr' ? 'proportional representation ensuring that coalitions are the norm' : 'a first-past-the-post system rewarding the biggest parties'}. The country now ${state}: growth is ${b.gdp_growth.toFixed(1)}%, unemployment ${b.unemployment.toFixed(1)}% and debt ${Math.round(b.debt_to_gdp)}% of output. Voters lean ${Math.abs(lean) < 15 ? 'towards the centre' : lean < 0 ? 'left' : 'right'}, and the ${governing.name} holds office with an electorate that is impatient for results.`;
  const summary = `A ${sector} economy that ${state}.`.slice(0, 110);
  return { demonym: demonymFor(s.name), backstory, summary, tags: deriveTags(s), regions, parties, governingPartyId: governing.id, titles: defaultTitles(s.system) };
}

export const formatPop = (m: number) => (m >= 100 ? `${Math.round(m)} million` : m >= 10 ? `${m.toFixed(0)} million` : m >= 1 ? `${m.toFixed(1)} million` : `${Math.round(m * 1000)} thousand`);

interface AiCustom {
  demonym: string;
  backstory: string;
  summary: string;
  tags: string[];
  regions: { id: string; name: string; pop: number; lean: number; urban: number }[];
  parties: { id: string; name: string; short: string; color: string; econ: number; social: number; share: number; seats: number; blurb: string }[];
  governing_party_id: string;
  titles: Titles;
}

/** Cleans the AI's invented world into something the engine can rely on. */
function fromAi(ai: AiCustom, s: CustomSettings): Generated {
  const seen = new Set<string>();
  const regionsRaw = ai.regions.map((r, i) => {
    let id = slug(r.id || r.name) || `region-${i}`;
    while (seen.has(id)) id += '-x';
    seen.add(id);
    return { id, name: r.name.trim() || `Region ${i + 1}`, pop: Math.max(0.01, Number(r.pop) || 0.1), lean: clamp(Number(r.lean) || 0, -1, 1), urban: clamp(Number(r.urban) || 0.5, 0, 1) };
  });
  const popSum = regionsRaw.reduce((a, r) => a + r.pop, 0);
  const regions: Region[] = regionsRaw.map((r) => ({ ...r, pop: Math.round((r.pop / popSum) * 1000) / 1000 }));

  const pids = new Set<string>();
  const colors: string[] = [];
  let parties: Party[] = ai.parties.map((p, i) => {
    let id = slug(p.id || p.name) || `party-${i}`;
    while (pids.has(id)) id += '-x';
    pids.add(id);
    let color = HEX.test(p.color) ? p.color : FALLBACK_COLORS[i % FALLBACK_COLORS.length];
    if (colors.some((c) => colorDistance(c, color) < 40)) color = FALLBACK_COLORS.find((c) => colors.every((u) => colorDistance(u, c) >= 40)) ?? color;
    colors.push(color);
    return {
      id,
      name: p.name.trim(),
      short: (p.short || p.name.slice(0, 3)).toUpperCase().slice(0, 4),
      color,
      econ: clamp(Math.round(Number(p.econ) || 0), -100, 100),
      social: clamp(Math.round(Number(p.social) || 0), -100, 100),
      share: Math.max(0.1, Number(p.share) || 1),
      seats: 0,
      blurb: p.blurb,
    };
  });
  parties = normaliseShares(parties);
  // trust the AI's seat split only when it already sums to the total, otherwise derive it from vote share
  const aiSeats = ai.parties.map((p) => Math.max(0, Math.round(Number(p.seats) || 0)));
  if (aiSeats.reduce((a, b) => a + b, 0) === s.seats) parties = parties.map((p, i) => ({ ...p, seats: aiSeats[i] }));
  else parties = normaliseSeats(parties, s.seats, s.electoral === 'fptp' ? 1.35 : 1);

  const gid = slug(ai.governing_party_id);
  const governing = parties.find((p) => p.id === gid) ?? [...parties].sort((a, b) => b.seats - a.seats)[0];
  const tags = ai.tags.filter((t) => ALL_TAGS.includes(t)).slice(0, 4);
  const def = defaultTitles(s.system);
  const titles = { ...def } as Titles;
  for (const k of Object.keys(def) as (keyof Titles)[]) if (typeof ai.titles?.[k] === 'string' && ai.titles[k].trim()) titles[k] = ai.titles[k].trim();

  return {
    demonym: ai.demonym.trim() || demonymFor(s.name),
    backstory: ai.backstory.trim(),
    summary: ai.summary.trim().slice(0, 140),
    tags: tags.length ? tags : deriveTags(s),
    regions,
    parties,
    governingPartyId: governing.id,
    titles,
  };
}

export function assembleCountry(s: CustomSettings, g: Generated): Country {
  const m = mechanics(s);
  return {
    id: `custom-${slug(s.name) || 'country'}`,
    name: s.name.trim(),
    demonym: g.demonym,
    flag: s.flag,
    population: s.population,
    gdpBn: m.gdpBn,
    currency: '$',
    currencyCode: (slug(s.name).replace(/-/g, '').slice(0, 2) + 'D').toUpperCase().padEnd(3, 'X'),
    system: s.system,
    electoral: s.electoral,
    seats: s.seats,
    economy: s.economy,
    publicLean: s.publicLean,
    tags: g.tags,
    summary: g.summary,
    backstory: g.backstory,
    startYear: 2026,
    baseline: { ...s.baseline },
    budget: m.budget,
    revenue: m.revenue,
    trendGrowth: m.trendGrowth,
    naturalUnemployment: m.naturalUnemployment,
    interestRate: m.interestRate,
    regions: g.regions,
    parties: g.parties,
    governingPartyId: g.governingPartyId,
    titles: g.titles,
    termYears: 4,
    source: 'Custom country',
    custom: true,
  };
}

/** Asks the AI to write the national backstory, parties and politicians; falls back to an invented but consistent offline world. */
export async function buildCustomCountry(settings: CustomSettings): Promise<Country> {
  return (await generateCustomCountry(settings)).country;
}

/** Same as buildCustomCountry, but also reports whether the offline fallback wrote the world. */
export async function generateCustomCountry(settings: CustomSettings): Promise<{ country: Country; offline: boolean }> {
  const s: CustomSettings = { ...settings, name: settings.name.trim(), seats: Math.round(settings.seats) };
  const { data, offline } = await withFallback<Generated>(
    async () => {
      const ai = await api<AiCustom>('/world/custom-country', {
        name: s.name,
        population_millions: s.population,
        economy_type: s.economy,
        political_system: s.system,
        electoral_system: s.electoral === 'pr' ? 'proportional representation' : 'first-past-the-post',
        seats: s.seats,
        public_lean: s.publicLean,
        lean_description: 'public lean runs from -100 (far left) to +100 (far right)',
        starting_indicators: s.baseline,
        currency: 'generic dollar',
      });
      return fromAi(ai, s);
    },
    () => offlineGenerated(s),
  );
  return { country: assembleCountry(s, data), offline };
}
