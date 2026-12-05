import type {
  Background,
  Beliefs,
  Character,
  Country,
  Faction,
  FocusPersona,
  GroupKey,
  LogoSpec,
  Newspaper,
  Party,
  Politician,
  Ratings,
  Rung,
} from '../../shared/types';
import { GROUP_KEYS } from '../../shared/types';
import { makeNames } from '../engine/names';
import { coalitionOptions } from '../engine/elections';
import { calibrate, overallApproval, regionApproval, restingApproval } from '../engine/politics';
import { clamp, makeRng, type Rng } from '../engine/rng';
import { pollContext, tickLabel } from './selectors';
import { ensureDefaults } from './systems';
import type { CareerState, GameState, StartMode } from './state';

export const BACKGROUNDS: Record<Background, { label: string; blurb: string; strengths: string; weaknesses: string; ratings: Partial<Ratings>; funds: number; favour: number; local: number; media: number }> = {
  teacher: { label: 'Teacher', blurb: 'Twenty years in a classroom. You know every family in town.', strengths: 'Likeable, trusted locally, strong with parents and public sector', weaknesses: 'Little money, thin economic credibility', ratings: { likeability: 8, trust: 5, competence: -2 }, funds: 3, favour: 0, local: 10, media: 0 },
  lawyer: { label: 'Lawyer', blurb: 'Barrister. Sharp in a cross-examination, less so at the school gate.', strengths: 'Competent, quick in debates and interviews, well connected', weaknesses: 'Seen as aloof', ratings: { competence: 10, likeability: -5 }, funds: 10, favour: 5, local: 0, media: 3 },
  farmer: { label: 'Farmer', blurb: 'Third-generation farm. Rural networks run deep.', strengths: 'Trusted, strong rural base, farmers back you', weaknesses: 'Weak in cities, limited media profile', ratings: { trust: 8, likeability: 3, competence: -2 }, funds: 6, favour: 0, local: 15, media: -2 },
  business: { label: 'Business owner', blurb: 'Built a company from a unit on an industrial estate.', strengths: 'Money, business endorsements, economic credibility', weaknesses: 'Suspicion you serve your own interests', ratings: { competence: 6, trust: -5 }, funds: 25, favour: 3, local: 5, media: 2 },
  activist: { label: 'Activist', blurb: 'Organiser, campaigner, a familiar face at every protest.', strengths: 'Energy, social media reach, young voters', weaknesses: 'Party establishment wary of you', ratings: { likeability: 5, competence: -3, recognition: 4 }, funds: 2, favour: -8, local: 8, media: 10 },
  doctor: { label: 'Doctor', blurb: 'GP with a waiting room full of voters.', strengths: 'Highest trust of any profession, credible on health', weaknesses: 'New to the political game', ratings: { trust: 12, competence: 6 }, funds: 8, favour: 2, local: 8, media: 0 },
  journalist: { label: 'Journalist', blurb: 'Former political correspondent. You know where the bodies are buried.', strengths: 'Name recognition, media contacts', weaknesses: 'Colleagues remember what you wrote about them', ratings: { recognition: 10, trust: -3 }, funds: 4, favour: -5, local: 2, media: 15 },
  union: { label: 'Trade unionist', blurb: 'Shop steward turned regional organiser.', strengths: 'Party members and public sector workers back you', weaknesses: 'Business distrusts you', ratings: { trust: 4, likeability: 3 }, funds: 5, favour: 6, local: 8, media: 2 },
  soldier: { label: 'Former officer', blurb: 'Served overseas. Calm under pressure.', strengths: 'Trust, discipline, credibility on security', weaknesses: 'Stiff on camera', ratings: { trust: 8, competence: 5, likeability: -3 }, funds: 5, favour: 4, local: 4, media: 0 },
  economist: { label: 'Economist', blurb: 'Central bank, then a think tank. You have the spreadsheets.', strengths: 'Competence on the economy, policy depth', weaknesses: 'Comes across as dry', ratings: { competence: 12, likeability: -6 }, funds: 6, favour: 3, local: 0, media: 4 },
};

/** Actual governing arrangements where the seat arithmetic alone would guess wrong. Empty = single party or minority. */
const REAL_PARTNERS: Record<string, string[]> = {
  ireland: ['fine-gael', 'independents'],
  'ireland-2008': ['greens', 'pd'],
  germany: ['spd'],
  spain: ['sumar'],
  italy: ['forza-italia', 'lega'],
  poland: ['lewica', 'td'],
  sweden: ['kd'],
  japan: ['ishin'],
  portugal: [],
  canada: [],
  france: [],
  usa: [],
  argentina: [],
  'argentina-2001': [],
  'usa-2008': [],
  'uk-1979': [],
  'greece-2010': [],
};

export interface NewGameOptions {
  country: Country;
  mode: StartMode;
  player: { name: string; gender: Politician['gender']; age: number; background: Background; regionId: string; beliefs: Beliefs };
  path: 'join' | 'found';
  partyId?: string;
  newParty?: { name: string; short: string; color: string; logo: LogoSpec; manifesto: string };
  seed?: number;
}

const NEWSPAPER_TEMPLATES: { slant: Newspaper['slant']; style: string; names: string[] }[] = [
  { slant: 'centre', style: 'sober broadsheet of record, measured and detailed', names: ['The {D} Times', 'The {D} Record', 'The National Ledger'] },
  { slant: 'tabloid', style: 'punchy right-leaning tabloid, short sentences, outrage and puns', names: ['The Daily Herald', 'The {D} Sun', 'The Evening Star'] },
  { slant: 'left', style: 'liberal-left paper, focused on fairness, public services and the environment', names: ['The {D} Guardian', 'The Observer Weekly', 'The Clarion'] },
  { slant: 'business', style: 'financial daily, markets and fiscal credibility first', names: ['The Business Post', 'The Financial Courier', 'The Market Journal'] },
];

const JOURNALISTS: { title: string; personality: string; voice: string }[] = [
  { title: 'presenter of the flagship evening news programme', personality: 'Forensic, polite, relentless. Asks the same question twice if dodged.', voice: 'Short precise questions, quotes your own words back at you' },
  { title: 'political editor at a tabloid', personality: 'Instinct for the human angle and the gaffe. Thinks politicians are slippery.', voice: 'Blunt, colloquial, likes yes-or-no questions' },
  { title: 'economics editor at the paper of record', personality: 'Numbers first. Will ask how you pay for it.', voice: 'Calm, technical, presses on costings and trade-offs' },
];

function factionsFor(party: Party): Faction[] {
  const left = party.econ < 0;
  return [
    { id: 'f-modern', name: left ? 'The Renewal group' : 'The Modernisers', stance: left ? 'Pragmatic centre-left, fiscal credibility, electable' : 'Socially liberal, pro-business, reformist', strength: 0.45 },
    { id: 'f-trad', name: left ? 'The Grassroots Left' : 'The Heartland group', stance: left ? 'Traditional left, unions, public ownership, anti-austerity' : 'Socially conservative, rural and small-town, sceptical of change', strength: 0.4 },
  ];
}

function makeCharacter(rng: Rng, partial: Partial<Character> & Pick<Character, 'id' | 'name' | 'role' | 'title'>): Character {
  return {
    econ: 0,
    social: 0,
    personality: '',
    voice: '',
    ambition: 50,
    relationship: 0,
    memory: [],
    active: true,
    ...partial,
  };
}

function defaultRedLines(p: Party): string[] {
  const out: string[] = [];
  if (p.econ < -20) out.push('No cuts to welfare or public sector pay', 'No privatisation of public services');
  else if (p.econ > 30) out.push('No increase in income or corporate tax', 'Deficit must fall each year');
  else out.push('No tax rises on middle incomes');
  if (p.social < -30) out.push('Climate spending must not be cut');
  if (p.social > 30) out.push('No liberalisation of immigration rules');
  return out.slice(0, 3);
}

function personas(country: Country, rng: Rng): FocusPersona[] {
  const names = makeNames(country.id, rng, 6);
  const jobs = ['nurse', 'delivery driver', 'retired bus driver', 'software developer', 'dairy farmer', 'small shop owner', 'student', 'secondary teacher', 'warehouse supervisor', 'accountant'];
  const picks = rng.shuffle(jobs).slice(0, 6);
  return names.map((n, i) => {
    const age = picks[i].includes('retired') ? rng.int(66, 78) : picks[i] === 'student' ? rng.int(19, 23) : rng.int(26, 60);
    const region = rng.pick(country.regions);
    const party = rng.pick(country.parties.slice(0, 4));
    return { id: `fp${i}`, name: n, age, occupation: picks[i], regionId: region.id, vote: party.name, bio: '' };
  });
}

function startRatings(bg: Background, mode: StartMode): Ratings {
  const base: Ratings = mode === 'career' ? { trust: 50, competence: 45, likeability: 52, recognition: 6 } : { trust: 50, competence: 56, likeability: 50, recognition: 88 };
  const mod = BACKGROUNDS[bg].ratings;
  return {
    trust: clamp(base.trust + (mod.trust ?? 0), 5, 95),
    competence: clamp(base.competence + (mod.competence ?? 0), 5, 95),
    likeability: clamp(base.likeability + (mod.likeability ?? 0), 5, 95),
    recognition: clamp(base.recognition + (mod.recognition ?? 0), 1, 99),
  };
}

export function officeTitle(s: Pick<GameState, 'rung' | 'country' | 'player' | 'parties' | 'playerPartyId' | 'career' | 'gov'>, rung: Rung = s.rung): string {
  const t = s.country.titles;
  const party = s.parties.find((p) => p.id === s.playerPartyId);
  const region = s.country.regions.find((r) => r.id === s.player.regionId)?.name ?? '';
  switch (rung) {
    case 'member':
      return `${party?.name ?? 'Party'} member, ${region}`;
    case 'councillor':
      return `${cap(t.councillor)}, ${region}`;
    case 'candidate':
      return `${party?.short ?? ''} candidate for ${region}`;
    case 'backbencher':
      return `${t.member} for ${region}`;
    case 'frontbench':
      return s.career.portfolio ? `${s.career.portfolio} spokesperson` : 'Front bench spokesperson';
    case 'minister':
      return s.career.portfolio ? `${t.minister} for ${s.career.portfolio}` : t.minister;
    case 'leader':
      return s.gov.inPower ? `${party?.name} leader` : `${t.oppositionLeader === 'Leader of the Opposition' ? 'Leader of' : 'Leader,'} ${party?.name}`;
    case 'head':
      return t.headOfGov;
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function newGame(opts: NewGameOptions): GameState {
  const seed = opts.seed ?? Math.floor(Math.random() * 1e9);
  const rng = makeRng(seed, 'world');
  const country: Country = structuredClone(opts.country);
  let parties: Party[] = country.parties.map((p) => ({ ...p }));
  let playerPartyId: string;

  if (opts.mode !== 'career' && !opts.partyId) opts.partyId = country.governingPartyId;
  if (opts.path === 'found' && opts.newParty && opts.mode === 'career') {
    const np = opts.newParty;
    const econ = opts.player.beliefs.economy;
    const social = Math.round((opts.player.beliefs.social + opts.player.beliefs.immigration * 0.5) / 1.5);
    parties.push({ id: 'player-party', name: np.name, short: np.short, color: np.color, econ, social, share: 1.2, seats: 0, blurb: np.manifesto.slice(0, 90), isPlayer: true, founded: true, logo: np.logo, manifesto: np.manifesto });
    playerPartyId = 'player-party';
    const tot = parties.reduce((s, p) => s + p.share, 0);
    parties = parties.map((p) => ({ ...p, share: (p.share / tot) * 100 }));
  } else {
    playerPartyId = opts.partyId ?? parties[0].id;
    parties = parties.map((p) => (p.id === playerPartyId ? { ...p, isPlayer: true } : p));
  }
  const pp = parties.find((p) => p.id === playerPartyId)!;

  const ratings = startRatings(opts.player.background, opts.mode);
  const player: Politician = { ...opts.player, partyId: playerPartyId, ratings };
  const bg = BACKGROUNDS[opts.player.background];

  const rung: Rung = opts.mode === 'career' ? (opts.path === 'found' ? 'leader' : 'member') : 'head';
  const seats: Record<string, number> = {};
  for (const p of parties) seats[p.id] = p.seats;
  // minority governing parties start in the most natural coalition available
  const governing = [country.governingPartyId];
  const known = REAL_PARTNERS[country.id];
  if (known) governing.push(...known.filter((id) => parties.some((p) => p.id === id)));
  else if (country.system === 'parliamentary' && (seats[country.governingPartyId] ?? 0) < Math.floor(country.seats / 2) + 1) {
    const opt = coalitionOptions(parties, seats, country.seats, country.governingPartyId)[0];
    if (opt) governing.push(...opt.partners);
  }

  // ---- characters
  const used: string[] = [opts.player.name];
  const characters: Character[] = [];
  const byShare = [...parties].sort((a, b) => b.share - a.share);
  for (const p of byShare.filter((x, i) => (i < 5 || governing.includes(x.id)) && x.id !== 'independents')) {
    if (p.id === playerPartyId && rung !== 'member') continue;
    if (p.founded) continue;
    const [name] = makeNames(country.id, rng, 1, used);
    used.push(name);
    const isPlayerLeader = p.id === playerPartyId;
    const isHead = p.id === country.governingPartyId;
    const isPartner = governing.includes(p.id) && !isHead && governing.includes(playerPartyId) && rung === 'head';
    characters.push(
      makeCharacter(rng, {
        id: `lead-${p.id}`,
        name,
        role: isPlayerLeader ? 'party_leader' : isPartner ? 'coalition_partner' : 'other_leader',
        title: isHead ? `${country.titles.headOfGov}, leader of ${p.name}` : `Leader of ${p.name}`,
        partyId: p.id,
        econ: p.econ,
        social: p.social,
        personality: isHead ? 'Seasoned, defensive of the record, guarded' : 'Combative, quick, sees every misstep as an opening',
        voice: 'Direct parliamentary register',
        ambition: 70,
        relationship: isPlayerLeader ? 15 : -10,
        redLines: defaultRedLines(p),
      }),
    );
  }
  const rivalNames = makeNames(country.id, rng, 3, used);
  used.push(...rivalNames);
  const facs = factionsFor(pp);
  characters.push(
    makeCharacter(rng, { id: 'rival-1', name: rivalNames[0], role: 'rival', title: `Senior figure, ${pp.name}`, partyId: playerPartyId, econ: pp.econ + 15, social: pp.social - 10, personality: 'Polished, ambitious, patient. Will strike when you look weak.', voice: 'Smooth, praises you while undermining you', ambition: 85, relationship: -5, factionId: facs[0].id, mpBase: 34 }),
    makeCharacter(rng, { id: 'rival-2', name: rivalNames[1], role: 'rival', title: `${pp.name} backbench veteran`, partyId: playerPartyId, econ: pp.econ - 15, social: pp.social + 15, personality: 'Old-school, loyal to the membership, blunt and stubborn.', voice: 'Plain-spoken, folksy, cutting', ambition: 60, relationship: 0, factionId: facs[1].id, mpBase: 26 }),
    makeCharacter(rng, { id: 'ally-1', name: rivalNames[2], role: 'colleague', title: `${pp.name} colleague`, partyId: playerPartyId, econ: pp.econ, social: pp.social, personality: 'Loyal, practical, a fixer who knows the numbers in the parliamentary party.', voice: 'Warm, conspiratorial', ambition: 30, relationship: 30 }),
  );
  facs[0].leaderId = 'rival-1';
  facs[1].leaderId = 'rival-2';
  const jNames = makeNames(country.id, rng, 3, used);
  const papers: Newspaper[] = NEWSPAPER_TEMPLATES.slice(0, 4).map((tpl, i) => ({ id: `paper-${i}`, name: rng.pick(tpl.names).replace('{D}', country.demonym), slant: tpl.slant, style: tpl.style }));
  JOURNALISTS.forEach((j, i) =>
    characters.push(makeCharacter(rng, { id: `journo-${i}`, name: jNames[i], role: 'journalist', title: j.title, outlet: i === 1 ? papers[1].name : i === 2 ? papers[3].name : 'National Broadcaster', personality: j.personality, voice: j.voice, ambition: 40 })),
  );

  const lean = country.publicLean / 100;
  const groups = {} as Record<GroupKey, number>;
  for (const g of GROUP_KEYS) {
    const rest = restingApproval(pp, g, ratings, lean * 30);
    groups[g] = Math.round(opts.mode === 'career' ? rest * 0.85 : rest + 4);
  }
  const approval = overallApproval(groups);
  const regions: Record<string, number> = {};
  for (const r of country.regions) regions[r.id] = regionApproval(r, groups, pp);


  const termYears = country.termYears || 4;
  const historicalNext: Record<string, number> = { 'ireland-2008': 2011, 'uk-1979': 1983, 'greece-2010': 2012, 'usa-2008': 2012, 'argentina-2001': 2003 };
  const nextElectionYear = opts.mode === 'historical' ? historicalNext[country.id] ?? country.startYear + termYears : opts.mode === 'quick' ? country.startYear + 3 : country.startYear + 2;

  const career: CareerState = {
    path: opts.path,
    ap: 4,
    maxAp: 4,
    partyFavour: clamp(30 + bg.favour, 0, 100),
    funds: bg.funds + (opts.path === 'found' ? 20 : 0),
    localSupport: clamp(15 + bg.local, 0, 100),
    mediaAttention: clamp(5 + bg.media + (opts.path === 'found' ? 8 : 0), 0, 100),
    endorsements: [],
    memberSupport: opts.path === 'found' ? 100 : 4,
    mpSupport: opts.path === 'found' ? 100 : 0,
    candidates: 0,
    councilSeat: false,
    parliamentSeat: opts.mode !== 'career',
    selected: false,
    nextLocal: 2,
    nextGeneral: 5,
    localIssues: [],
    log: [],
    flags: {},
  };

  const state = {
    v: 1,
    id: `run_${seed.toString(36)}`,
    seed,
    createdAt: Date.now(),
    mode: opts.mode,
    country,
    parties,
    playerPartyId,
    phase: opts.mode === 'career' ? 'career' : 'government',
    t: 0,
    year: country.startYear,
    player,
    rung,
    office: '',
    career,
    indicators: { ...country.baseline },
    budget: structuredClone(country.budget),
    lastBudget: structuredClone(country.budget),
    pipeline: [],
    history: [],
    polls: [],
    approval,
    groups,
    regions,
    gov: {
      inPower: rung === 'head',
      governing,
      headName: '',
      seats,
      nextElectionYear,
      lastElectionYear: country.startYear - 1,
      pledges: [],
      coalitionStability: 70,
      partyUnity: 70,
      yearsInPower: 0,
      step: 'briefing',
      recurring: [],
    },
    characters,
    factions: facs,
    newspapers: papers,
    personas: personas(country, rng),
    feed: [],
    news: [],
    frontPages: [],
    events: [],
    decisions: [],
    scandals: [],
    timeline: [],
    elections: [],
    conversations: [],
    draft: { text: '', budget: structuredClone(country.budget), responses: {} },
    screen: opts.mode === 'career' ? 'career' : 'briefing',
    calib: {},
    momentum: opts.path === 'found' ? { 'player-party': 0.4 } : {},
    memberSupportHistory: [],
  } as unknown as GameState;
  state.office = officeTitle(state);
  const head = state.characters.find((c) => c.partyId === country.governingPartyId && c.role !== 'rival' && c.role !== 'colleague');
  state.gov.headName = rung === 'head' ? player.name : head?.name ?? 'The government';
  state.polls.push({ label: tickLabel(state), t: 0, shares: Object.fromEntries(parties.map((p) => [p.id, Math.round(p.share * 10) / 10])), approval });
  // the baseline is last year's outturn; the first playable year is startYear
  state.history.push({ year: state.year - 1, indicators: { ...state.indicators }, approval, groups: { ...groups }, polls: state.polls[0].shares, ratings: { ...ratings }, inPower: rung === 'head' });
  state.timeline.push({
    t: 0,
    label: tickLabel(state),
    title: rung === 'head' ? `Took office as ${country.titles.headOfGov}` : opts.path === 'found' ? `Founded ${pp.name}` : `Joined ${pp.name}`,
    detail: rung === 'head' ? `Leading ${pp.name} in government.` : `${BACKGROUNDS[opts.player.background].label} from ${country.regions.find((r) => r.id === opts.player.regionId)?.name}.`,
    kind: 'office',
  });
  if (rung === 'head') {
    state.career.memberSupport = 64;
    state.career.mpSupport = 61;
  }
  // calibrate against the live poll context so the opening polls match real ones exactly
  const { calib: _ignored, ...ctx } = pollContext(state);
  state.calib = calibrate(ctx);
  return ensureDefaults(state);
}
