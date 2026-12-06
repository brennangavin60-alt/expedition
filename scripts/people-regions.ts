// Prints region ids per country, used to write the citizen place tables.
import { COUNTRIES } from '../src/data/countries';

for (const c of COUNTRIES) console.log(`${c.id}: ${c.regions.map((r) => `${r.id}(${r.urban})`).join(' ')}`);
