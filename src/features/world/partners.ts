import type { Character, Country, TradePartner } from '../../../shared/types';
import { clamp, makeRng, round } from '../../engine/rng';
import type { Rng } from '../../engine/rng';
import { bankFor } from '../../engine/names';
import type { GameState } from '../../game/state';

interface PartnerSpec {
  id: string;
  name: string;
  kind: 'bloc' | 'country';
  /** share of exports, %, approximate */
  share: number;
  /** relationship at the start, -100..100 */
  rel: number;
  /** the player's country belongs to it */
  member?: boolean;
  /** title of their (fictional) leader */
  leaderTitle: string;
  /** which name bank the fictional leader draws from */
  names: 'european' | 'american' | 'british' | 'east_asian' | 'chinese' | 'japanese' | 'korean' | 'gulf' | 'latin' | 'african' | 'slavic';
  /** what is usually live with them */
  issue: string;
}

const EU = (rel: number, share: number, member: boolean, name = 'European Union', issue = 'Single market access and the next budget round'): PartnerSpec => ({ id: 'eu', name, kind: 'bloc', share, rel, member, leaderTitle: member ? 'President of the Commission' : 'Chief trade negotiator', names: 'european', issue });
const US = (rel: number, share: number, issue = 'Tariffs and corporate investment'): PartnerSpec => ({ id: 'us', name: 'United States', kind: 'country', share, rel, leaderTitle: 'President', names: 'american', issue });
const UK = (rel: number, share: number, issue = 'Border arrangements and trade in goods'): PartnerSpec => ({ id: 'uk', name: 'United Kingdom', kind: 'country', share, rel, leaderTitle: 'Prime Minister', names: 'british', issue });
const CN = (rel: number, share: number, issue = 'Market access and investment screening'): PartnerSpec => ({ id: 'china', name: 'China', kind: 'country', share, rel, leaderTitle: 'Premier', names: 'chinese', issue });
const bloc = (id: string, name: string, share: number, rel: number, names: PartnerSpec['names'], issue: string, leaderTitle = 'Chair of the council'): PartnerSpec => ({ id, name, kind: 'bloc', share, rel, leaderTitle, names, issue });
const nation = (id: string, name: string, share: number, rel: number, names: PartnerSpec['names'], issue: string, leaderTitle = 'Prime Minister'): PartnerSpec => ({ id, name, kind: 'country', share, rel, leaderTitle, names, issue });

/** Share of exports and relationships are rounded estimates, enough to size trade effects. The player's own bloc is never listed as a foreign partner. */
const TABLE: Record<string, PartnerSpec[]> = {
  ireland: [EU(35, 37, true), US(30, 28, 'Tax rules and the multinationals that sit in both countries'), UK(25, 10), CN(5, 5)],
  uk: [EU(10, 42, false, 'European Union', 'Border checks, standards and the trade agreement'), US(30, 18), CN(0, 6), bloc('indopac', 'Indo-Pacific trade bloc', 8, 20, 'east_asian', 'Accession terms and tariff schedules')],
  usa: [bloc('namerica', 'North American partners', 27, 30, 'american', 'Border, auto rules of origin and energy trade'), EU(20, 17, false, 'European Union', 'Standards, digital rules and steel'), CN(-15, 8, 'Tariffs, technology controls and supply chains'), UK(40, 4), bloc('indopac', 'Indo-Pacific allies', 12, 25, 'east_asian', 'Security cooperation and chip supply')],
  germany: [EU(40, 52, true), US(25, 9), CN(5, 8, 'Car exports and industrial investment'), UK(15, 6)],
  france: [EU(35, 52, true), US(25, 8), UK(10, 6), CN(0, 5), bloc('africa', 'African partner states', 5, 15, 'african', 'Development finance and migration')],
  italy: [EU(30, 52, true), US(30, 10), UK(15, 5), CN(5, 3), bloc('mediterranean', 'Mediterranean partners', 6, 10, 'gulf', 'Energy supply and migration routes')],
  spain: [EU(35, 62, true), US(25, 5), UK(15, 7), CN(0, 2), bloc('latam', 'Latin American partners', 6, 30, 'latin', 'Investment and visas')],
  greece: [EU(15, 50, true), US(30, 3), nation('turkey', 'Turkey', 6, -10, 'gulf', 'Maritime borders and migration', 'President'), UK(10, 4), CN(10, 3, 'Port investment')],
  portugal: [EU(35, 70, true), US(25, 6), UK(25, 6), CN(10, 2), nation('brazil', 'Brazil', 5, 30, 'latin', 'Language ties, investment and visas', 'President')],
  netherlands: [EU(40, 70, true), UK(20, 8), US(25, 5), CN(0, 3, 'Chip equipment export controls')],
  sweden: [EU(25, 55, true), nation('norway', 'Norway', 6, 45, 'european', 'Energy and Nordic cooperation'), US(25, 8), UK(15, 6), CN(5, 4)],
  poland: [EU(10, 78, true), nation('ukraine', 'Eastern neighbours', 5, 40, 'slavic', 'Refugees, transit and reconstruction', 'President'), US(35, 3, 'Troop presence and arms purchases'), UK(20, 5), CN(0, 3)],
  japan: [CN(-5, 22, 'Rare earths, tourism and territorial friction'), US(45, 19, 'Security guarantees and tariffs'), bloc('asean', 'ASEAN', 15, 25, 'east_asian', 'Supply chains and investment'), EU(25, 11, false, 'European Union', 'Trade agreement implementation'), nation('korea', 'South Korea', 6, 5, 'korean', 'Historical disputes and chip supply', 'President')],
  canada: [US(30, 75, 'Tariffs, lumber, energy and the border'), EU(30, 6, false, 'European Union', 'Trade agreement implementation'), CN(-10, 5, 'Canola, critical minerals and diplomacy'), UK(40, 3), bloc('indopac', 'Indo-Pacific bloc', 6, 20, 'east_asian', 'Accession and tariff schedules')],
  australia: [CN(0, 30, 'Export bans and tariffs on wine and barley'), nation('japan', 'Japan', 12, 40, 'japanese', 'Energy and agricultural exports'), US(45, 5), EU(15, 5, false, 'European Union', 'The long-stalled trade agreement'), bloc('asean', 'ASEAN', 12, 25, 'east_asian', 'Investment and regional security')],
  argentina: [bloc('mercosur', 'Mercosur partners', 20, 30, 'latin', 'External tariff and the stalled EU agreement'), CN(15, 9, 'Soy exports and currency swap lines'), US(15, 7, 'IMF politics and beef access'), EU(25, 15, false, 'European Union', 'The Mercosur trade agreement')],
  'ireland-2008': [EU(35, 60, true), US(30, 21), UK(25, 15), CN(5, 2)],
  'uk-1979': [EU(5, 40, true, 'European Economic Community', 'The budget contribution and farm policy'), US(40, 11, 'Interest rates and the Atlantic alliance'), bloc('commonwealth', 'Commonwealth partners', 14, 30, 'african', 'Preferences left over from the Empire'), bloc('gulf', 'Gulf oil states', 6, 15, 'gulf', 'Oil prices and arms contracts')],
  'greece-2010': [EU(10, 55, true, 'European Union', 'The bailout programme and its conditions'), US(30, 3), nation('turkey', 'Turkey', 6, -10, 'gulf', 'Maritime borders and migration', 'President'), CN(10, 3, 'Port investment'), bloc('balkans', 'Balkan neighbours', 8, 15, 'slavic', 'Cross-border trade and energy pipelines')],
  'usa-2008': [bloc('namerica', 'North American partners', 30, 30, 'american', 'Auto industry rescue and the border'), EU(25, 18, false, 'European Union', 'Financial regulation and the crash'), CN(10, 7, 'Currency, Treasury bond purchases and tariffs'), nation('japan', 'Japan', 5, 40, 'east_asian', 'Bond holdings and auto exports'), UK(40, 4)],
  'argentina-2001': [bloc('mercosur', 'Mercosur partners', 24, 30, 'latin', 'Brazil devalued; trade is under strain'), EU(15, 17, false, 'European Union', 'Farm access'), US(10, 11, 'IMF programme and its conditions'), CN(10, 4, 'Soy purchases')],
};

const OPENNESS: Record<string, number> = { ireland: 120, 'ireland-2008': 100, netherlands: 85, sweden: 50, germany: 50, poland: 55, portugal: 40, spain: 35, greece: 30, 'greece-2010': 25, canada: 33, uk: 32, 'uk-1979': 28, france: 32, italy: 32, japan: 22, usa: 12, 'usa-2008': 12, australia: 23, argentina: 15, 'argentina-2001': 11 };
const OPEN_BY_ECONOMY = { industrial: 40, services: 35, agricultural: 25, resource: 30, tech: 60 } as const;

export const opennessOf = (c: Country) => OPENNESS[c.id] ?? OPEN_BY_ECONOMY[c.economy] ?? 35;

/** Fallback for custom countries: the usual big partners plus the neighbours. */
function genericSpecs(c: Country): PartnerSpec[] {
  const eu = c.tags.some((t) => /eu|europe/i.test(t));
  return [EU(10, 25, eu), US(20, 14), CN(5, 14), bloc('region', `${c.demonym} regional neighbours`, 22, 25, 'european', 'Border trade and shared infrastructure')];
}
const specsFor = (c: Country): PartnerSpec[] => TABLE[c.id] ?? TABLE[c.id.split('-')[0]] ?? genericSpecs(c);

// ---- fictional foreign leaders (names are invented combinations, never real office-holders)
const BANKS: Record<PartnerSpec['names'], { first: string[]; last: string[] }> = {
  european: { first: ['Annika', 'Lucien', 'Teodor', 'Marit', 'Stefano', 'Ilse', 'Casimir', 'Renata', 'Bastien', 'Dorothea'], last: ['Vandermeer', 'Halloran-Voss', 'Marchetti', 'Linde', 'Duarte', 'Kowal', 'Brenner', 'Aubry', 'Solheim', 'Castellan'] },
  american: { first: ['Wendell', 'Marisol', 'Garrett', 'Lorraine', 'Dexter', 'Imani', 'Colt', 'Beverly', 'Tobias', 'Renee'], last: ['Aldridge', 'Quintero', 'Haverford', 'Tolliver', 'Strand', 'Okonkwo', 'Prescott', 'Barlow', 'Lindgren', 'Mazur'] },
  british: { first: ['Clive', 'Philippa', 'Edmund', 'Saskia', 'Hamish', 'Verity', 'Alistair', 'Bronwen', 'Rupert', 'Jasmin'], last: ['Warrender', 'Tillotson', 'Coombe', 'Haldane-Reid', 'Spearing', 'Ibbotson', 'Delacourt', 'Mandeville', 'Rowntree', 'Ashdown-Pike'] },
  east_asian: { first: ['Haoran', 'Mei-Ling', 'Takumi', 'Jiyoon', 'Wenxuan', 'Akiko', 'Daichi', 'Shu-Fen', 'Minjun', 'Yuna'], last: ['Zhao-Lin', 'Okabe', 'Seo', 'Tran', 'Feng', 'Hayashida', 'Gao', 'Moriwaki', 'Baek', 'Qiu'] },
  chinese: { first: ['Haoran', 'Meilin', 'Wenxuan', 'Shufen', 'Jingyi', 'Zhiwei', 'Xiaoyu', 'Ruoxi', 'Boyuan', 'Lanying'], last: ['Zhao-Lin', 'Feng', 'Gao', 'Qiu', 'Tang', 'Shen', 'Luo', 'Wei-Han', 'Xue', 'Pan'] },
  japanese: { first: ['Takumi', 'Akiko', 'Daichi', 'Haruka', 'Ryota', 'Sayuri', 'Kenji', 'Mitsuko', 'Naoki', 'Chiyo'], last: ['Okabe', 'Hayashida', 'Moriwaki', 'Tachibana', 'Ishikura', 'Nomura-Sato', 'Kuroda', 'Fujimaru', 'Hoshino', 'Yamashiro'] },
  korean: { first: ['Jiyoon', 'Minjun', 'Yuna', 'Seojin', 'Taehyun', 'Haeun', 'Dohyun', 'Sooyeon', 'Junseo', 'Eunji'], last: ['Seo', 'Baek', 'Han-Lee', 'Yoon', 'Jeong', 'Kwon', 'Shin', 'Moon', 'Cho', 'Bae'] },
  gulf: { first: ['Karim', 'Layla', 'Tariq', 'Samira', 'Idris', 'Noor', 'Rashid', 'Yasmin', 'Faisal', 'Dalia'], last: ['Al-Harbi', 'Mansour', 'Haddad', 'Qureshi', 'Bensalem', 'Karaman', 'Nasser', 'Demir', 'Rahal', 'Yilmaz'] },
  latin: { first: ['Rodrigo', 'Valeria', 'Emilio', 'Marisa', 'Joaquín', 'Catalina', 'Matías', 'Renata', 'Héctor', 'Luciana'], last: ['Almeida', 'Cordero', 'Ibarra', 'Montenegro', 'Quiroga', 'Saldanha', 'Ferrer', 'Villalba', 'Teixeira', 'Arce'] },
  african: { first: ['Kwesi', 'Amara', 'Tendai', 'Zainab', 'Oluwaseun', 'Nia', 'Thabo', 'Fatou', 'Chidi', 'Selam'], last: ['Mensah-Boateng', 'Okafor-Reid', 'Dlamini', 'Diallo', 'Abara', 'Ncube', 'Tessema', 'Banda', 'Osei', 'Kamara'] },
  slavic: { first: ['Marek', 'Oksana', 'Bogdan', 'Katarzyna', 'Viktor', 'Zofia', 'Radek', 'Halyna', 'Tomasz', 'Irena'], last: ['Nowicki-Hart', 'Kravets', 'Dvorak', 'Wisniewski', 'Petrenko', 'Horvat', 'Sokolov-Lang', 'Zielinski', 'Marek', 'Bondar'] },
};

function leaderName(rng: Rng, kind: PartnerSpec['names'], taken: Set<string>): string {
  const bank = BANKS[kind];
  for (let i = 0; i < 40; i++) {
    const n = `${rng.pick(bank.first)} ${rng.pick(bank.last)}`;
    if (!taken.has(n)) {
      taken.add(n);
      return n;
    }
  }
  return `${rng.pick(bank.first)} ${rng.pick(bank.last)}`;
}

const PERSONALITIES = [
  'Patient and exact. Counts every concession and expects one back.',
  'Warm in public, hard in private. Never gives anything away for free.',
  'Dry and precise. Treats every meeting as a ledger.',
  'Courteous, unhurried, and very hard to move on anything that costs money.',
  'Plain-spoken. Wants a result to show the home press and will trade for it.',
];

export function leaderCharacter(s: GameState, spec: PartnerSpec, rng: Rng, taken: Set<string>): Character {
  const name = leaderName(rng, spec.names, taken);
  return {
    id: `fl-${spec.id}`,
    name,
    role: 'foreign_leader',
    title: `${spec.leaderTitle}, ${spec.name}`,
    econ: rng.int(-40, 60),
    social: rng.int(-40, 40),
    personality: rng.pick(PERSONALITIES),
    voice: 'Polite but transactional. Short, measured sentences. Always ties what they give to what they get.',
    ambition: rng.int(40, 80),
    relationship: spec.rel,
    memory: [],
    active: true,
  };
}

/** Builds the partner list and their fictional leaders. Idempotent: existing partners are kept. */
export function initPartners(s: GameState) {
  if (!s.country) return;
  const specs = specsFor(s.country);
  const open = opennessOf(s.country);
  const rng = makeRng(s.seed, 'world-partners');
  const taken = new Set([s.player.name, ...s.characters.map((c) => c.name)]);
  const have = new Set(s.partners.map((p) => p.id));
  for (const spec of specs) {
    if (have.has(spec.id)) continue;
    const rel = clamp(spec.rel + rng.int(-6, 6), -90, 90);
    const exposure = round((open * spec.share) / 100, 1);
    let leader = s.characters.find((c) => c.id === `fl-${spec.id}`);
    if (!leader) {
      leader = leaderCharacter(s, spec, rng, taken);
      leader.relationship = rel;
      s.characters.push(leader);
    }
    s.partners.push({ id: spec.id, name: spec.name, kind: spec.kind, relationship: rel, tradeShare: spec.share, leaderId: leader.id, member: spec.member, exposure, baseline: rel, issue: spec.issue, history: [{ year: s.year, relationship: rel }] });
  }
  // saves from before the exposure field existed
  for (const p of s.partners) {
    p.exposure ??= round((open * p.tradeShare) / 100, 1);
    p.baseline ??= p.relationship;
    p.history ??= [{ year: s.year, relationship: p.relationship }];
  }
}

/** What is normally live with a partner, before any summit changes the one-line status. */
export const baseIssue = (s: GameState, id: string) => specsFor(s.country).find((x) => x.id === id)?.issue ?? "";
export const partnerById = (s: GameState, id: string) => s.partners.find((p) => p.id === id);
export const leaderOfPartner = (s: GameState, p: TradePartner) => s.characters.find((c) => c.id === p.leaderId);
export const bankName = (c: Country) => bankFor(c.id);

export function relLabel(rel: number): string {
  if (rel >= 55) return 'Close';
  if (rel >= 25) return 'Warm';
  if (rel >= 0) return 'Cordial';
  if (rel >= -25) return 'Cool';
  if (rel >= -55) return 'Strained';
  return 'Hostile';
}

/** Moves a relationship and keeps the leader character in step. */
export function shiftRelationship(s: GameState, partnerId: string, delta: number, year = s.year) {
  const p = partnerById(s, partnerId);
  if (!p) return;
  p.relationship = clamp(round(p.relationship + delta, 1), -100, 100);
  const h = (p.history ??= []);
  const last = h[h.length - 1];
  if (last?.year === year) last.relationship = p.relationship;
  else h.push({ year, relationship: p.relationship });
  if (h.length > 30) h.splice(0, h.length - 30);
  const c = s.characters.find((x) => x.id === p.leaderId);
  if (c) c.relationship = p.relationship;
}
