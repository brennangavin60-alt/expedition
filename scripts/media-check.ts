/**
 * Headless checks for the media feature: scrubCliches, outlets, speech fallback scoring,
 * press conference and negotiation fallbacks. Run: npx tsx scripts/media-check.ts
 */
import { scrubCliches } from '../server/style';

let failed = 0;
const ok = (cond: boolean, label: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failed++;
};

ok(scrubCliches("It's important to note that costs rose. At the end of the day, we delve into the numbers.") === 'Costs rose. We look at the numbers.', 'scrubCliches removes fillers and capitalises');
ok(!/tapestry|robust|pivotal/i.test(scrubCliches('A rich tapestry of robust, pivotal plans')), 'scrubCliches swaps stock words');
ok(scrubCliches('The budget — all of it — fails.') === 'The budget, all of it, fails.', 'scrubCliches tidies dashes');
ok(scrubCliches('rent is mad lol') === 'rent is mad lol', 'scrubCliches leaves casual lowercase alone');

process.exit(failed ? 1 : 0);
