import type { CitizenLog, Citizen } from './types';

const pickBy = <T,>(seed: string, list: T[]): T => {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return list[h % list.length];
};

/** Plain fallback when the AI is unavailable: states what changed, in an ordinary voice. */
export function fallbackText(c: Citizen, log: CitizenLog, fmt: (n: number) => string): string {
  const we = c.plural;
  const I = we ? 'We' : 'I';
  const my = we ? 'our' : 'my';
  const us = we ? 'us' : 'me';
  const be = we ? 'are' : 'am';
  const n = log.snap;
  const p = log.prev;
  const seed = `${c.id}${log.year}`;
  const kinds = log.life.map((l) => l.kind);
  const out: string[] = [];

  if (n.job === 'abroad') {
    return kinds.includes('emigrated')
      ? `${I} have gone. There was not enough here for ${us}, and the rent abroad is lower than ${we ? 'ours' : 'mine'} was.`
      : pickBy(seed, [`Still abroad. ${I} watch the news from home and have not decided about coming back.`, `Another year away. The work is steady, but ${I} miss home.`]);
  }
  if (kinds.includes('lost_business')) out.push(`The business is closed. ${I} have ${fmt(Math.max(0, n.savings))} left to live on.`);
  else if (kinds.includes('bought_home')) out.push(`${I} got the keys. After years of saving it still feels tight, with ${fmt(n.housing)} a month going out.`);
  else if (kinds.includes('lost_job')) out.push(`${I} lost ${my} job this year, and the bills carry on.`);
  else if (kinds.includes('graduated')) out.push(log.life.find((l) => l.kind === 'graduated')!.label.includes('unemployment') ? `${I} graduated into a bad market. Applications go unanswered.` : `${I} start work now. The first pay went almost entirely on rent.`);
  else if (kinds.includes('found_job') || kinds.includes('new_business')) out.push(`${I} ${be} working again. It pays less than before, but it is something.`);
  else if (kinds.includes('returned')) out.push(`${I} came home. Prices have changed, and so has everyone's patience.`);
  else if (kinds.includes('raise')) out.push(`${I} got a pay rise, and for once it beat prices.`);
  if (kinds.includes('turned_on_you')) out.push(`${I} have stopped believing the government will fix anything.`);

  const rent = p.housing ? Math.round(((n.housing - p.housing) / p.housing) * 100) : 0;
  if (out.length < 2) {
    if (n.tenure === 'renting' && Math.abs(rent) >= 3) out.push(`Rent is ${fmt(n.housing)} a month, ${rent > 0 ? 'up' : 'down'} ${Math.abs(rent)}% on last year.`);
    else if (n.tenure === 'mortgage' && Math.abs(rent) >= 4) out.push(`The mortgage is ${fmt(n.housing)} a month, ${rent > 0 ? 'up' : 'down'} ${Math.abs(rent)}%.`);
  }
  if (out.length < 2) {
    if (n.wait - p.wait >= 3) out.push(`The hospital wait is ${n.wait} weeks now, ${n.wait - p.wait} longer than last year.`);
    else if (p.wait - n.wait >= 3) out.push(`The hospital wait has dropped to ${n.wait} weeks.`);
    else if (n.wait >= 20) out.push(`Still ${n.wait} weeks to see anyone at the hospital.`);
  }
  if (out.length < 2) {
    const real = n.income / Math.max(1, p.income) - 1;
    if (n.job === 'unemployed' || n.job === 'closed') out.push(`Money is the worry every week.`);
    else if (real > 0.03) out.push(pickBy(seed, [`Money is a little better than last year.`, `Pay went up more than prices this time.`]));
    else if (real < -0.01) out.push(pickBy(seed, [`Money is tighter than last year.`, `Prices went up faster than ${my} income.`]));
    else out.push(pickBy(seed, [`It was an ordinary year for ${us}, which counts for something.`, `Not much changed for ${us}. ${I} ${be} getting by.`, `${I} ${be} keeping up, just about.`]));
  }
  return out.slice(0, 3).join(' ');
}
