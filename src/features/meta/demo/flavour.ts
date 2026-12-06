/** Front pages, social posts and election-night commentary for demo mode, built from the request so they match the game. */

interface Paper {
  paper_id: string;
  name?: string;
  slant?: string;
}
interface Ind {
  gdp_growth?: number;
  unemployment?: number;
  deficit?: number;
  debt_to_gdp?: number;
  inflation?: number;
}

const f1 = (n: number | undefined, d = 1) => (typeof n === 'number' ? n.toFixed(d) : '');
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A short noun phrase for what a decision was about: "top income tax rate", "health spending". */
export interface What {
  what: string;
  dir: 'up' | 'down';
  tax: boolean;
  /** a clause rather than a budget line, e.g. "the decision to fund retraining on site" */
  phrase: boolean;
  /** verb that reads after "Government" */
  verb: string;
}

export function whatOf(summary: string): What {
  const s = summary.replace(/^Response to ".*?":\s*/i, '').split(/:\s/)[0].trim();
  const lowerS = s.toLowerCase();
  const dir: 'up' | 'down' = /\b(cut|reduce|lower|slash|freeze|scrap|abolish|trim|axe|end|save|saving|withdraw)/.test(lowerS) ? 'down' : 'up';
  const budget = lowerS.match(/(top income tax rate|corporate tax rate|vat)/);
  if (budget) return { what: budget[1] === 'vat' ? 'VAT' : budget[1], dir, tax: true, phrase: false, verb: dir === 'up' ? 'raises' : 'cuts' };
  const spend = lowerS.match(/(health|education|housing|defence|welfare|infrastructure|climate) spending/);
  if (spend) return { what: `${spend[1]} spending`, dir, tax: false, phrase: false, verb: dir === 'up' ? 'boosts' : 'cuts' };
  const words = s.replace(/[.!?].*$/, '').split(/\s+/).slice(0, 9).join(' ');
  return { what: `the decision to ${lower(words)}`, dir, tax: /tax|levy|vat|duty/.test(lowerS), phrase: true, verb: 'presses ahead with' };
}

function headlineFor(slant: string, w: What, n: number, ind: Ind, pick: number): string {
  const { what, dir, tax, phrase, verb } = w;
  const options: Record<string, string[]> = {
    centre: [`Government ${verb} ${what} as ${gapClause(ind.deficit)}`, `Cabinet signs off ${n} measures, led by ${what}`, `${cap(what)}: what it means for households`, `Opposition says ${what} falls short`],
    tabloid: [phrase ? `Now it's ${what}: who pays?` : tax && dir === 'up' ? `Taxman cometh: ${what} up` : dir === 'down' ? `Axe falls on ${what}` : `Cash for ${what}: who pays?`, `${cap(what)}: the bill lands`, `Jobless still rising, and now ${what}`, `What's in it for you? ${cap(what)} explained`],
    left: [phrase ? `Who wins and who loses from ${what}?` : dir === 'down' ? `Cuts to ${what} will hit the vulnerable first, say campaigners` : `More for ${what}, but is it enough?`, `${cap(what)}: those with least are asked for most`, `Unions warn ${what} risks deepening the slump`, `Campaigners question ${what}`],
    business: [`Markets weigh ${what} for a signal on public finances`, `${cap(gapClause(ind.deficit))}: investors look for a credible path`, `${cap(what)}: costings and risks`, `Bond investors watch the Government after ${what}`],
    right: [phrase ? `Government ${verb} ${what}: who is paying?` : tax && dir === 'up' ? `Another tax rise as ${what} goes up` : `${cap(what)}: the Government finally acts`, `Taxpayers asked to pay again after ${what}`, `Are the books heading in the right direction?`, `${cap(what)} tests taxpayers' patience`],
  };
  const list = options[slant] ?? options.centre;
  return list[pick % list.length];
}

export function frontPages(body: any, counter: number) {
  const papers: Paper[] = Array.isArray(body.papers) ? body.papers : [];
  const decisions: string[] = Array.isArray(body.decisions) ? body.decisions : [];
  const before: Ind = body.indicators_before ?? {};
  const after: Ind = body.indicators_after ?? {};
  const first = whatOf(decisions[0] ?? 'the budget');
  const year = body.year ?? '';
  const approval = body.approval ?? {};
  const jobs = `${f1(before.unemployment)}% to ${f1(after.unemployment)}%`;
  const gdp = `${f1(before.gdp_growth)}% to ${f1(after.gdp_growth)}%`;
  const moved = typeof approval.after === 'number' && typeof approval.before === 'number' ? approval.after - approval.before : 0;

  return {
    papers: papers.map((p, i) => {
      const slant = p.slant ?? 'centre';
      const hl = headlineFor(slant, first, decisions.length || 1, after, counter + i);
      const standfirst = {
        centre: `Unemployment moves from ${jobs} and growth from ${gdp} as the package takes effect.`,
        tabloid: `Jobless ${jobs}. The Government says it is working. Is it?`,
        left: `Campaigners and unions say the people who can least afford it are being asked to carry the adjustment.`,
        business: `Debt stands at ${f1(after.debt_to_gdp, 0)}% of GDP and ${gapClause(after.deficit)}. Investors want a path they can believe.`,
        right: `Debt at ${f1(after.debt_to_gdp, 0)}% of GDP and ${gapClause(after.deficit)}. The question is who is paying for what.`,
      }[slant] ?? '';
      const body_ = `${year ? `In ${year}, ` : ''}the Government has signed ${decisions.length || 'a number of'} decision${decisions.length === 1 ? '' : 's'} into law, among them ${first.phrase ? first.what : `the change to ${first.what}`}. Unemployment is now ${f1(after.unemployment)}% and growth ${f1(after.gdp_growth)}%. ${cap(gapClause(after.deficit))}. ${moved <= -2 ? 'The Government’s approval has fallen by ' + Math.abs(moved).toFixed(0) + ' points.' : moved >= 2 ? 'The Government’s approval has risen by ' + moved.toFixed(0) + ' points.' : 'Approval is little changed.'}`;
      return {
        paper_id: p.paper_id,
        headline: hl,
        standfirst,
        body: body_,
        secondary: [
          slant === 'business' ? 'Exchequer returns due on Monday' : slant === 'left' ? 'Hospital waiting lists: the numbers behind the headline' : slant === 'tabloid' ? 'Emigrants: the ones who left, and why' : 'Live register: what the monthly figures show',
          slant === 'business' ? 'Banks told to raise more capital' : slant === 'tabloid' ? 'Rent up again in Dublin' : 'Opposition leader to set out alternative budget',
        ],
      };
    }),
  };
}

// ------------------------------------------------------------------ social

const POSTS: { name: string; handle: string; persona: string; text: string; stance: 'for' | 'against' | 'mixed' }[] = [
  { name: 'Orla Kinsella', handle: '@orla_k_cork', persona: '41, practice nurse, Cork', text: 'Heard the figures on the radio. Nothing there about the ward being shut on our road. Still waiting.', stance: 'against' },
  { name: 'Declan Hurley', handle: '@dhurley_builds', persona: '47, self-employed electrician, Limerick', text: 'Third winter with half the work. If this brings the site back I will take it. Not holding my breath.', stance: 'mixed' },
  { name: 'Mairead Gallagher', handle: '@mairead_g', persona: '66, retired secretary, Donegal', text: 'They keep telling us there is no money, then they find billions for the banks. Explain that to my neighbour on the home help.', stance: 'against' },
  { name: 'Tadhg Moloney', handle: '@tadhgmoloney', persona: '29, software developer, Dublin', text: 'My employer says tax stability matters more than anything. Fair enough. The rent is still €1,900 for a one-bed.', stance: 'mixed' },
  { name: 'Siobhan Brady', handle: '@sbrady_teaches', persona: '38, primary teacher, Galway', text: 'Class sizes up again next September. 31 in a room built for 24. Yes, I know about the deficit.', stance: 'against' },
  { name: 'Colm Fahy', handle: '@colmfahy', persona: '52, dairy farmer, Tipperary', text: 'Fair play to them for not touching the farm payments this year. Fuel is the real killer for us.', stance: 'for' },
  { name: 'Niamh O’Dwyer', handle: '@niamhod', persona: '24, graduate, Waterford', text: 'Applied for 40 jobs since June. Two replies. Flights to Sydney are €1,100 one way.', stance: 'against' },
  { name: 'Eoin Mulcahy', handle: '@eoin_m', persona: '58, accountant, Kilkenny', text: 'Boring and necessary. Somebody had to say the numbers out loud.', stance: 'for' },
  { name: 'Bríd Nolan', handle: '@bridnolan_', persona: '44, shop manager, Sligo', text: 'Customers are buying half of what they bought last year. A VAT rise now would finish a few of us off.', stance: 'against' },
  { name: 'Ger Dunne', handle: '@gerdunne64', persona: '64, retired garda, Wexford', text: 'Not a bad week for the Government. Not a good one either. Wait for the figures at the end of the quarter.', stance: 'mixed' },
  { name: 'Aoife Reilly', handle: '@aoifereilly', persona: '33, social worker, Dublin', text: 'More people at the office every week and fewer staff. Whatever the plan is, it needs to say what happens to them.', stance: 'against' },
  { name: 'Pádraig Kelleher', handle: '@pkelleher', persona: '36, factory supervisor, Limerick', text: 'Our plant kept the second shift. That is the good news in my house. Not everyone down the road can say the same.', stance: 'for' },
  { name: 'Úna Hanlon', handle: '@unahanlon', persona: '71, retired, Mayo', text: 'My son is in Perth. My daughter is going in March. Tell me again how this is a recovery.', stance: 'against' },
  { name: 'Ronan Cassidy', handle: '@ronancassidy', persona: '45, publican, Kerry', text: 'Three nights a week now. If the excise goes up it will be two. Say what you like about the banks, the pub is the same.', stance: 'mixed' },
];

export function socialPosts(body: any, counter: number) {
  const count = Math.min(Number(body.count) || 8, 12);
  const approval = body.approval;
  const start = (counter * 3) % POSTS.length;
  const picked = Array.from({ length: count }, (_, i) => POSTS[(start + i * 2) % POSTS.length]);
  const unique = picked.filter((p, i, a) => a.findIndex((x) => x.handle === p.handle) === i);
  // when approval is rising, let the supportive posts lead
  const sorted = typeof approval === 'object' && approval && approval.after > approval.before ? [...unique].sort((a, b) => Number(b.stance === 'for') - Number(a.stance === 'for')) : unique;
  return { posts: sorted };
}

// ------------------------------------------------------------------ election night

export function electionFlavour(body: any) {
  const seats: Record<string, number> = body.seats ?? {};
  const shares: Record<string, number> = body.shares ?? {};
  const ranked = Object.entries(seats).sort((a, b) => b[1] - a[1]);
  const [lead, leadSeats] = ranked[0] ?? ['The largest party', 0];
  const [second, secondSeats] = ranked[1] ?? ['The second party', 0];
  const majority = body.majority ?? Math.floor((body.total_seats ?? 100) / 2) + 1;
  const player: string = body.player_party ?? '';
  const playerSeats = seats[player] ?? 0;
  const hasMajority = leadSeats >= majority;
  const cons: { name: string; winners?: string[]; top?: { party: string; share: number }[] }[] = Array.isArray(body.constituencies) ? body.constituencies : [];
  const line = (c: (typeof cons)[number], i: number) => {
    const top = c.top?.[0];
    const runner = c.top?.[1];
    const win = c.winners?.[0] ?? top?.party ?? 'a candidate';
    const opts = [
      `${c.name}: first count has ${top?.party ?? win} ahead on ${f1(top?.share, 0)}%, with ${runner?.party ?? 'the field'} close behind. Transfers will decide it.`,
      `In ${c.name}, ${win} is looking safe. The tallymen say it is down to the last seat.`,
      `${c.name} is the one to watch. ${runner?.party ?? 'The challenger'} needs a strong run of transfers to catch ${top?.party ?? win}.`,
      `A seat for ${win} in ${c.name}, and that one will hurt someone watching in another party.`,
    ];
    return opts[i % opts.length];
  };
  const lines: string[] = [];
  lines.push('Early boxes are in. Too early to call, but the tallies are consistent with the exit poll.');
  for (let i = 0; i < Math.min(4, cons.length); i++) lines.push(line(cons[i], i));
  lines.push(hasMajority ? `${lead} has passed the majority line on ${leadSeats} seats. The question now is how big.` : `Nobody is near ${majority} seats. ${lead} on ${leadSeats} will need partners.`);
  lines.push(player && playerSeats ? `${player} ends the night on ${playerSeats} seats. ${playerSeats >= (seats[lead] ?? 0) ? 'That is the largest group.' : 'That is not enough on its own.'}` : `${second} is on ${secondSeats} seats. The talk now turns to who will talk to whom.`);
  lines.push('The count centres are emptying. Coalition talks, if there are any, start in the morning.');
  const headline = hasMajority ? `${lead} wins outright with ${leadSeats} seats` : `${lead} largest party on ${leadSeats} seats, short of a majority`;
  const analysis = `${lead} took ${f1(shares[lead], 1)}% of first preferences and ${leadSeats} seats${hasMajority ? '' : `, ${majority - leadSeats} short of a majority`}. ${player && player !== lead ? `${player} finished on ${f1(shares[player], 1)}% and ${playerSeats} seats. ` : ''}Voters were judging a government that had spent a term cutting, and turnout in the cities decided several of the closest seats.`;
  return { headline, commentary: lines.slice(0, 8), analysis };
}

/** The state of the budget as a clause that reads right for a deficit or a surplus. */
export function gapClause(d?: number): string {
  if (typeof d !== 'number') return 'the public finances are under pressure';
  if (d > 0.5) return 'the deficit is ' + d.toFixed(1) + '% of GDP';
  if (d < -0.5) return 'the budget is in surplus by ' + Math.abs(d).toFixed(1) + '% of GDP';
  return 'the budget is close to balance';
}
