import type { Country } from '../../../shared/types';
import type { Archetype } from './types';

/** [region id, place, occupation] for each of the five recurring citizens, per real country. */
type Place = [string, string, string];
type Table = Record<Archetype, Place>;

const PLACES: Record<string, Table> = {
  ireland: {
    nurse: ['galway-west', 'Castlebar, Co. Mayo', 'nurse at the regional hospital'],
    student: ['dublin', 'Dublin', 'student renting a room near the college'],
    farmer: ['border-midlands', 'Co. Longford', 'dairy and beef farmer'],
    retired: ['cork-munster-south', 'Kinsale, Co. Cork', 'retired couple living on the State pension'],
    business: ['commuter-belt', 'Naas, Co. Kildare', 'runs a small builders\' merchant'],
  },
  uk: {
    nurse: ['north-east-yorkshire', 'Sunderland', 'NHS ward nurse'],
    student: ['london', 'London', 'student renting a shared flat'],
    farmer: ['south-west', 'Devon', 'sheep and arable farmer'],
    retired: ['wales-ni', 'Swansea', 'retired couple living on the state pension'],
    business: ['midlands', 'Leicester', 'runs a small printing firm'],
  },
  usa: {
    nurse: ['midwest', 'Dayton, Ohio', 'hospital nurse'],
    student: ['northeast', 'Boston', 'graduate student renting a room'],
    farmer: ['midwest', 'Iowa', 'corn and soy farmer'],
    retired: ['south-atlantic', 'Tampa, Florida', 'retired couple on Social Security'],
    business: ['texas-southwest', 'San Antonio, Texas', 'owns an auto repair shop'],
  },
  germany: {
    nurse: ['east', 'Chemnitz', 'hospital nurse'],
    student: ['berlin', 'Berlin', 'student renting a room in a shared flat'],
    farmer: ['bavaria', 'Lower Bavaria', 'dairy farmer'],
    retired: ['nrw', 'Duisburg', 'retired couple living on state pensions'],
    business: ['baden-wuerttemberg', 'Reutlingen', 'runs a small machine-parts workshop'],
  },
  france: {
    nurse: ['north-hauts-de-france', 'Lens', 'hospital nurse'],
    student: ['ile-de-france', 'Paris', 'student renting a studio'],
    farmer: ['southwest', 'Gers', 'wheat and sunflower farmer'],
    retired: ['southeast', 'Avignon', 'retired couple living on pensions'],
    business: ['west', 'Rennes', 'owns a bakery'],
  },
  italy: {
    nurse: ['south', 'Bari', 'hospital nurse'],
    student: ['lazio-rome', 'Rome', 'student renting a room'],
    farmer: ['northeast', 'the Veneto plain', 'vineyard and maize farmer'],
    retired: ['centre', 'Perugia', 'retired couple living on pensions'],
    business: ['northwest', 'Bergamo', 'runs a small textile workshop'],
  },
  spain: {
    nurse: ['andalusia', 'Jaén', 'hospital nurse'],
    student: ['madrid', 'Madrid', 'student renting a room'],
    farmer: ['castile', 'Palencia', 'cereal farmer'],
    retired: ['valencia-murcia', 'Alicante', 'retired couple living on pensions'],
    business: ['catalonia', 'Girona', 'owns a small restaurant'],
  },
  greece: {
    nurse: ['peloponnese-west', 'Patras', 'public hospital nurse'],
    student: ['attica', 'Athens', 'student renting a flat'],
    farmer: ['thessaly-central', 'Larissa plain', 'cotton and olive grower'],
    retired: ['islands-crete', 'Chania, Crete', 'retired couple living on pensions'],
    business: ['thessaloniki-macedonia', 'Thessaloniki', 'owns a small taverna'],
  },
  portugal: {
    nurse: ['centro', 'Viseu', 'hospital nurse'],
    student: ['lisbon', 'Lisbon', 'student renting a room'],
    farmer: ['alentejo', 'Beja', 'cork and wheat farmer'],
    retired: ['algarve', 'Faro', 'retired couple living on pensions'],
    business: ['porto-norte', 'Braga', 'runs a small shoe workshop'],
  },
  netherlands: {
    nurse: ['north', 'Groningen', 'hospital nurse'],
    student: ['randstad-west', 'Amsterdam', 'student renting a room'],
    farmer: ['brabant-limburg', 'North Brabant', 'pig and dairy farmer'],
    retired: ['east', 'Zwolle', 'retired couple living on the state pension'],
    business: ['utrecht-gelderland', 'Arnhem', 'owns a bike shop'],
  },
  sweden: {
    nurse: ['norrland', 'Umeå', 'hospital nurse'],
    student: ['stockholm', 'Stockholm', 'student renting a sublet'],
    farmer: ['skane-south', 'Skåne', 'grain farmer'],
    retired: ['small-towns', 'Växjö', 'retired couple living on pensions'],
    business: ['west-gothenburg', 'Borås', 'runs a small carpentry firm'],
  },
  poland: {
    nurse: ['east', 'Lublin', 'hospital nurse'],
    student: ['mazovia', 'Warsaw', 'student renting a room'],
    farmer: ['greater-poland-west', 'Greater Poland', 'pig and grain farmer'],
    retired: ['silesia-lesser-poland', 'Katowice', 'retired couple living on pensions'],
    business: ['pomerania-north', 'Gdynia', 'owns a small logistics firm'],
  },
  japan: {
    nurse: ['tohoku-hokkaido', 'Sendai', 'hospital nurse'],
    student: ['tokyo-kanto', 'Tokyo', 'student renting a one-room flat'],
    farmer: ['chugoku-shikoku', 'Kagawa', 'rice and vegetable farmer'],
    retired: ['kansai', 'Nara', 'retired couple living on pensions'],
    business: ['chubu', 'Hamamatsu', 'runs a small parts factory'],
  },
  canada: {
    nurse: ['atlantic', 'Moncton, New Brunswick', 'hospital nurse'],
    student: ['ontario', 'Toronto', 'student renting a room'],
    farmer: ['prairies', 'Saskatchewan', 'wheat and canola farmer'],
    retired: ['bc', 'Kelowna, British Columbia', 'retired couple living on pensions'],
    business: ['alberta', 'Red Deer, Alberta', 'owns a small trucking firm'],
  },
  australia: {
    nurse: ['queensland', 'Townsville', 'hospital nurse'],
    student: ['victoria', 'Melbourne', 'student renting a share house'],
    farmer: ['nsw', 'the Riverina', 'wheat and sheep farmer'],
    retired: ['sa', 'Adelaide', 'retired couple living on the age pension'],
    business: ['wa', 'Perth', 'runs a small landscaping firm'],
  },
  argentina: {
    nurse: ['northwest', 'San Miguel de Tucumán', 'public hospital nurse'],
    student: ['buenos-aires-city', 'Buenos Aires', 'student renting a room'],
    farmer: ['pampas', 'Córdoba province', 'soy and maize farmer'],
    retired: ['gba', 'Quilmes', 'retired couple living on pensions'],
    business: ['cuyo', 'Mendoza', 'owns a small wine-tasting business'],
  },
};

const GENERIC_OCC: Record<Archetype, string> = {
  nurse: 'nurse in the public health service',
  student: 'student renting a room',
  farmer: 'family farmer',
  retired: 'retired couple living on pensions',
  business: 'runs a small business',
};

export function placeFor(country: Country, a: Archetype): { regionId: string; place: string; occupation: string } {
  const base = country.id.split('-')[0];
  const hit = PLACES[base]?.[a];
  if (hit && country.regions.some((r) => r.id === hit[0])) return { regionId: hit[0], place: hit[1], occupation: hit[2] };
  // custom countries: choose by how urban each region is
  const byUrban = [...country.regions].sort((x, y) => y.urban - x.urban);
  const pick = {
    student: byUrban[0],
    farmer: byUrban[byUrban.length - 1],
    nurse: byUrban[Math.floor(byUrban.length / 2)],
    retired: byUrban[Math.min(byUrban.length - 1, 1)],
    business: byUrban[Math.floor((byUrban.length - 1) / 3)],
  }[a];
  return { regionId: pick.id, place: pick.name, occupation: GENERIC_OCC[a] };
}

// ------------------------------------------------------------------ state capacity

/**
 * How reliably the state turns an announced programme into something that works, 0..1.
 * Rough judgement from public indicators of government effectiveness and project delivery;
 * historical crisis starts are lower than the modern country.
 */
const CAPACITY: Record<string, number> = {
  sweden: 0.82,
  netherlands: 0.8,
  germany: 0.72,
  canada: 0.74,
  australia: 0.72,
  japan: 0.74,
  france: 0.66,
  uk: 0.62,
  ireland: 0.6,
  usa: 0.6,
  spain: 0.56,
  portugal: 0.55,
  poland: 0.55,
  italy: 0.48,
  greece: 0.45,
  argentina: 0.4,
  'ireland-2008': 0.62,
  'uk-1979': 0.5,
  'greece-2010': 0.3,
  'usa-2008': 0.62,
  'argentina-2001': 0.25,
};

export function stateCapacity(country: Country): number {
  const exact = CAPACITY[country.id];
  if (exact !== undefined) return exact;
  const base = CAPACITY[country.id.split('-')[0]];
  if (base !== undefined) return base;
  // custom countries: a middling state, nudged by wealth and by what the backstory tags say
  let c = 0.55;
  if (country.tags.includes('high unemployment')) c -= 0.05;
  if (country.tags.includes('corruption') || country.tags.includes('weak institutions')) c -= 0.1;
  if (country.economy === 'resource' || country.economy === 'agricultural') c -= 0.04;
  if (country.gdpBn / Math.max(1, country.population) > 40) c += 0.06;
  return Math.max(0.2, Math.min(0.85, c));
}
