// Builds public/maps/<country>.json from Natural Earth 10m data: admin-1 units merged into each
// country's game regions (src/data/countries.ts), plus the outline, the largest cities and the main rivers.
// Natural Earth is public domain. Download the four files below into a folder first, then:
//   npx tsx scripts/build-maps.ts /tmp/ne
//   ne_10m_admin_1_states_provinces.geojson, ne_10m_populated_places_simple.geojson,
//   ne_10m_rivers_lake_centerlines.geojson, ne_10m_admin_0_countries.geojson
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import polygonClipping from 'polygon-clipping';

const src = process.argv[2] ?? '/tmp/ne';
const out = 'public/maps';
mkdirSync(out, { recursive: true });
const tmp = join(src, 'work');
mkdirSync(tmp, { recursive: true });

type P = Record<string, any>;
type Rule = (p: P) => string | null;

const by = (table: Record<string, string[]>) => {
  const m = new Map<string, string>();
  for (const [r, names] of Object.entries(table)) for (const n of names) m.set(n, r);
  return m;
};

const IRL = by({
  dublin: ['Dublin', 'Dún Laoghaire–Rathdown', 'Fingal', 'South Dublin'],
  'commuter-belt': ['Meath', 'Kildare', 'Wicklow', 'Louth'],
  'cork-munster-south': ['Cork', 'Kerry', 'Waterford', 'Wexford', 'Kilkenny', 'Carlow', 'South Tipperary'],
  'limerick-mid-west': ['Limerick', 'Clare', 'North Tipperary'],
  'galway-west': ['Galway', 'Mayo', 'Roscommon'],
  'border-midlands': ['Donegal', 'Leitrim', 'Cavan', 'Monaghan', 'Sligo', 'Laoighis', 'Offaly', 'Westmeath', 'Longford'],
});
const USA = by({
  northeast: ['Maine', 'New Hampshire', 'Vermont', 'Massachusetts', 'Rhode Island', 'Connecticut', 'New York', 'New Jersey', 'Pennsylvania'],
  midwest: ['Ohio', 'Indiana', 'Illinois', 'Michigan', 'Wisconsin', 'Minnesota', 'Iowa', 'Missouri', 'North Dakota', 'South Dakota', 'Nebraska', 'Kansas'],
  'south-atlantic': ['Delaware', 'Maryland', 'District of Columbia', 'Virginia', 'West Virginia', 'North Carolina', 'South Carolina', 'Georgia', 'Florida'],
  'deep-south': ['Kentucky', 'Tennessee', 'Alabama', 'Mississippi', 'Arkansas', 'Louisiana', 'Oklahoma'],
  'texas-southwest': ['Texas', 'New Mexico', 'Arizona'],
  'mountain-west': ['Montana', 'Idaho', 'Wyoming', 'Colorado', 'Utah', 'Nevada'],
  pacific: ['Washington', 'Oregon', 'California'],
});
const DEU = by({
  nrw: ['Nordrhein-Westfalen'],
  bavaria: ['Bayern'],
  'baden-wuerttemberg': ['Baden-Württemberg'],
  'lower-saxony-north': ['Niedersachsen', 'Schleswig-Holstein', 'Hamburg', 'Bremen'],
  'hesse-southwest': ['Hessen', 'Rheinland-Pfalz', 'Saarland'],
  east: ['Sachsen', 'Sachsen-Anhalt', 'Thüringen', 'Brandenburg', 'Mecklenburg-Vorpommern'],
  berlin: ['Berlin'],
});
const FRA = by({
  'ile-de-france': ['Île-de-France'],
  'north-hauts-de-france': ['Hauts-de-France', 'Normandie'],
  west: ['Bretagne', 'Pays de la Loire', 'Centre-Val de Loire'],
  southwest: ['Nouvelle-Aquitaine', 'Occitanie'],
  southeast: ["Provence-Alpes-Côte-d'Azur"],
  'rhone-alpes': ['Auvergne-Rhône-Alpes'],
  east: ['Grand Est', 'Bourgogne-Franche-Comté'],
  overseas: ['Corse'],
});
const ITA = by({
  northwest: ['Piemonte', "Valle d'Aosta", 'Lombardia', 'Liguria'],
  northeast: ['Veneto', 'Trentino-Alto Adige', 'Friuli-Venezia Giulia', 'Emilia-Romagna'],
  centre: ['Toscana', 'Umbria', 'Marche'],
  'lazio-rome': ['Lazio'],
  south: ['Abruzzo', 'Molise', 'Campania', 'Apulia', 'Basilicata', 'Calabria'],
  islands: ['Sicily', 'Sardegna'],
});
const ESP = by({
  madrid: ['Madrid'],
  catalonia: ['Cataluña'],
  andalusia: ['Andalucía'],
  'valencia-murcia': ['Valenciana', 'Murcia'],
  'basque-north': ['País Vasco', 'Foral de Navarra', 'Galicia', 'Asturias', 'Cantabria', 'La Rioja'],
  castile: ['Castilla y León', 'Castilla-La Mancha', 'Aragón'],
  'islands-extremadura': ['Islas Baleares', 'Extremadura'],
});
const GRC = by({
  attica: ['Attiki'],
  'thessaloniki-macedonia': ['Kentriki Makedonia', 'Ayion Oros'],
  'peloponnese-west': ['Peloponnisos', 'Dytiki Ellada', 'Ionioi Nisoi'],
  'thessaly-central': ['Thessalia', 'Stereá Elláda'],
  north: ['Ipeiros', 'Dytiki Makedonia', 'Anatoliki Makedonia kai Thraki'],
  'islands-crete': ['Kriti', 'Notio Aigaio', 'Voreio Aigaio'],
});
const PRT = by({
  lisbon: ['Lisboa', 'Setúbal'],
  'porto-norte': ['Porto', 'Braga', 'Viana do Castelo', 'Vila Real', 'Bragança'],
  centro: ['Aveiro', 'Coimbra', 'Leiria', 'Viseu', 'Guarda', 'Castelo Branco', 'Santarém'],
  alentejo: ['Évora', 'Portalegre', 'Beja'],
  algarve: ['Faro'],
  islands: ['Madeira'],
});
const NLD = by({
  'randstad-west': ['Noord-Holland', 'Zuid-Holland', 'Zeeland'],
  'utrecht-gelderland': ['Utrecht', 'Gelderland'],
  'brabant-limburg': ['Noord-Brabant', 'Limburg'],
  north: ['Groningen', 'Friesland', 'Drenthe'],
  east: ['Overijssel', 'Flevoland'],
});
const SWE = by({
  stockholm: ['Stockholm'],
  'west-gothenburg': ['Västra Götaland', 'Halland', 'Värmland'],
  'skane-south': ['Skåne', 'Blekinge'],
  'east-central': ['Uppsala', 'Södermanland', 'Västmanland', 'Orebro', 'Östergötland', 'Gotland'],
  'small-towns': ['Jönköping', 'Kronoberg', 'Kalmar'],
  norrland: ['Dalarna', 'Gävleborg', 'Jämtland', 'Västernorrland', 'Västerbotten', 'Norrbotten'],
});
const POL = by({
  mazovia: ['Masovian'],
  'silesia-lesser-poland': ['Silesian', 'Lesser Poland', 'Opole'],
  'pomerania-north': ['Pomeranian', 'West Pomeranian', 'Warmian-Masurian', 'Kuyavian-Pomeranian'],
  'greater-poland-west': ['Greater Poland', 'Lower Silesian', 'Lubusz'],
  central: ['Łódź', 'Świętokrzyskie'],
  east: ['Podlachian', 'Lublin', 'Subcarpathian'],
});
const JPN = by({
  'tokyo-kanto': ['Kanto'],
  kansai: ['Kinki'],
  chubu: ['Chubu'],
  'kyushu-okinawa': ['Kyushu', 'Okinawa'],
  'tohoku-hokkaido': ['Tohoku', 'Hokkaido'],
  'chugoku-shikoku': ['Chugoku', 'Shikoku'],
});
const JPN_NAMES = by({ kansai: ['Mie', 'Nara', 'Wakayama', 'Ōsaka', 'Kyōto', 'Hyōgo', 'Shiga'], 'kyushu-okinawa': ['Okinawa', 'Saga', 'Nagasaki'], 'tohoku-hokkaido': ['Hokkaidō'] });
const CAN = by({
  ontario: ['Ontario'],
  quebec: ['Québec'],
  bc: ['British Columbia', 'Yukon'],
  alberta: ['Alberta', 'Northwest Territories'],
  prairies: ['Saskatchewan', 'Manitoba', 'Nunavut'],
  atlantic: ['New Brunswick', 'Nova Scotia', 'Prince Edward Island', 'Newfoundland and Labrador'],
});
const AUS = by({
  nsw: ['New South Wales', 'Jervis Bay Territory'],
  victoria: ['Victoria'],
  queensland: ['Queensland'],
  wa: ['Western Australia'],
  sa: ['South Australia'],
  'tas-act-nt': ['Tasmania', 'Australian Capital Territory', 'Northern Territory'],
});
const ARG = by({
  'buenos-aires-city': ['Ciudad de Buenos Aires'],
  pampas: ['Córdoba', 'Santa Fe', 'Entre Ríos', 'La Pampa', 'Buenos Aires'],
  northwest: ['Salta', 'Jujuy', 'Tucumán', 'Catamarca', 'Santiago del Estero', 'La Rioja'],
  northeast: ['Formosa', 'Chaco', 'Corrientes', 'Misiones'],
  cuyo: ['Mendoza', 'San Juan', 'San Luis'],
  patagonia: ['Neuquén', 'Río Negro', 'Chubut', 'Santa Cruz', 'Tierra del Fuego'],
});

const gbr: Rule = (p) => {
  if (p.geonunit === 'Scotland') return 'scotland';
  if (p.geonunit === 'Wales' || p.geonunit === 'Northern Ireland') return 'wales-ni';
  const r = p.region as string;
  if (r === 'Greater London') return 'london';
  if (['South East', 'Eastern', 'East'].includes(r)) return 'south-east';
  if (['South West', 'South Western'].includes(r)) return 'south-west';
  if (['West Midlands', 'East Midlands'].includes(r)) return 'midlands';
  if (r === 'North West') return 'north-west';
  if (['North East', 'Yorkshire and the Humber'].includes(r)) return 'north-east-yorkshire';
  return null;
};

const COUNTRIES: { id: string; a3: string; rule: Rule }[] = [
  { id: 'ireland', a3: 'IRL', rule: (p) => IRL.get(p.name) ?? null },
  { id: 'uk', a3: 'GBR', rule: gbr },
  { id: 'usa', a3: 'USA', rule: (p) => USA.get(p.name) ?? null },
  { id: 'germany', a3: 'DEU', rule: (p) => DEU.get(p.name) ?? null },
  { id: 'france', a3: 'FRA', rule: (p) => FRA.get(p.region) ?? null },
  { id: 'italy', a3: 'ITA', rule: (p) => ITA.get(p.region) ?? null },
  { id: 'spain', a3: 'ESP', rule: (p) => ESP.get(p.region) ?? null },
  { id: 'greece', a3: 'GRC', rule: (p) => GRC.get(p.name) ?? null },
  { id: 'portugal', a3: 'PRT', rule: (p) => PRT.get(p.name) ?? null },
  { id: 'netherlands', a3: 'NLD', rule: (p) => NLD.get(p.name) ?? null },
  { id: 'sweden', a3: 'SWE', rule: (p) => SWE.get(p.name) ?? null },
  { id: 'poland', a3: 'POL', rule: (p) => POL.get(p.name) ?? null },
  { id: 'japan', a3: 'JPN', rule: (p) => JPN_NAMES.get(p.name) ?? JPN.get(p.region) ?? null },
  { id: 'canada', a3: 'CAN', rule: (p) => CAN.get(p.name) ?? null },
  { id: 'australia', a3: 'AUS', rule: (p) => AUS.get(p.name) ?? null },
  { id: 'argentina', a3: 'ARG', rule: (p) => ARG.get(p.name) ?? null },
];

const read = (f: string) => JSON.parse(readFileSync(join(src, f), 'utf8'));
const admin1 = read('ne_10m_admin_1_states_provinces.geojson');
const places = read('ne_10m_populated_places_simple.geojson');

/** A polygon roughly `km` around a point, for carving Greater Buenos Aires out of its province. */
function circle(lon: number, lat: number, km: number): [number, number][][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    pts.push([lon + (km / (111 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a), lat + (km / 111) * Math.sin(a)]);
  }
  return [pts];
}
const asMulti = (g: any): any => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

function inside(pt: [number, number], rings: number[][][]): boolean {
  let c = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
    }
  return c;
}

const ms = (args: string[]) => execFileSync('node_modules/.bin/mapshaper', args, { stdio: ['ignore', 'ignore', 'inherit'] });

for (const c of COUNTRIES) {
  const feats: any[] = [];
  const dropped = new Set<string>();
  for (const f of admin1.features) {
    if (f.properties.adm0_a3 !== c.a3) continue;
    const region = c.rule(f.properties);
    if (!region) {
      dropped.add(f.properties.name);
      continue;
    }
    if (c.id === 'argentina' && f.properties.name === 'Buenos Aires') {
      const ring = circle(-58.45, -34.62, 48);
      const gba = polygonClipping.intersection(asMulti(f.geometry), ring);
      const rest = polygonClipping.difference(asMulti(f.geometry), ring);
      feats.push({ type: 'Feature', properties: { region: 'gba' }, geometry: { type: 'MultiPolygon', coordinates: gba } });
      feats.push({ type: 'Feature', properties: { region: 'pampas' }, geometry: { type: 'MultiPolygon', coordinates: rest } });
      continue;
    }
    feats.push({ type: 'Feature', properties: { region }, geometry: f.geometry });
  }
  const inFile = join(tmp, `${c.id}-in.geojson`);
  writeFileSync(inFile, JSON.stringify({ type: 'FeatureCollection', features: feats }));
  const regFile = join(tmp, `${c.id}-regions.json`);
  const outlineFile = join(tmp, `${c.id}-outline.json`);
  const riverFile = join(tmp, `${c.id}-rivers.json`);
  // simplify once on the merged regions so shared borders stay shared
  ms([inFile, '-dissolve', 'region', '-simplify', 'visvalingam', 'percentage=6%', 'keep-shapes', '-filter-islands', 'min-area=40km2', '-o', regFile, 'format=geojson', 'precision=0.001']);
  ms([regFile, '-dissolve', '-o', outlineFile, 'format=geojson', 'precision=0.001']);
  ms([join(src, 'ne_10m_rivers_lake_centerlines.geojson'), '-filter', `scalerank <= ${['usa', 'canada', 'australia', 'argentina'].includes(c.id) ? 7 : 11} && featurecla == "River"`, '-clip', outlineFile, '-simplify', 'percentage=20%', '-o', riverFile, 'format=geojson', 'precision=0.001']);

  const regions = JSON.parse(readFileSync(regFile, 'utf8'));
  const outline = JSON.parse(readFileSync(outlineFile, 'utf8'));
  const rivers = JSON.parse(readFileSync(riverFile, 'utf8'));
  const geoms = (x: any): any[] => x.geometries ?? x.features?.map((f: any) => f.geometry) ?? [];
  const rings: number[][][] = geoms(outline).flatMap((g: any) => asMulti(g).flat());
  const cities = places.features
    .filter((f: any) => f.properties.adm0_a3 === c.a3)
    .map((f: any) => ({ name: f.properties.name as string, lon: +f.geometry.coordinates[0].toFixed(3), lat: +f.geometry.coordinates[1].toFixed(3), pop: f.properties.pop_max as number, capital: /Admin-0 capital/.test(f.properties.featurecla) }))
    .filter((p: any) => inside([p.lon, p.lat], rings))
    .sort((a: any, b: any) => b.pop - a.pop)
    .slice(0, 40);
  const data = {
    id: c.id,
    source: 'Natural Earth 10m (public domain)',
    regions: regions.features.map((f: any) => ({ id: f.properties.region, geometry: f.geometry })),
    outline: geoms(outline)[0],
    rivers: geoms(rivers).filter(Boolean).map((g: any) => (g.type === 'LineString' ? [g.coordinates] : g.coordinates)).flat(),
    cities,
  };
  const file = join(out, `${c.id}.json`);
  writeFileSync(file, JSON.stringify(data));
  console.log(c.id.padEnd(12), `${data.regions.length} regions`, `${cities.length} cities`, `${data.rivers.length} rivers`, `${Math.round(JSON.stringify(data).length / 1024)} kB`, dropped.size ? `dropped: ${[...dropped].join(', ')}` : '');
}
