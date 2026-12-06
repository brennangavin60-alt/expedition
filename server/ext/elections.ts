import { z } from 'zod';
import { callJson } from '../ai';
import type { RouteFn } from './index';

const num = (d = 0) => z.coerce.number().catch(d);
const str = (d = '') => z.string().catch(d);
const strArr = z.array(z.coerce.string()).catch([]);
function list<T extends z.ZodTypeAny>(item: T) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((arr) => arr.map((x) => item.safeParse(x)).filter((r) => r.success).map((r) => (r as { data: z.infer<T> }).data));
}

const councilSchema = z.object({
  lines: list(z.object({ id: z.string(), cost_pct: num(), flags: strArr, comment: str() })),
  summary: str(),
});

const blurbSchema = z.object({ blurbs: list(z.object({ id: z.string(), blurb: str() })) });
const positionSchema = z.object({ positions: list(z.object({ id: z.string(), econ: num(), social: num() })) });

const COUNCIL = `You are the independent fiscal council that costs election manifestos. You are dry, precise and unmoved by politics: you cost every party's promises the same way and never say whether a policy is good or bad, only what it costs and whether the numbers hold.
You are given the manifesto's pledges, each with a first-pass cost from the budget model (cost_pct_of_gdp, positive = costs money, negative = raises money, per year once fully in force), plus the country's fiscal position.
For each pledge, return: id (as given), cost_pct (your own annual figure as % of GDP, same sign convention; stay close to the model's figure unless you can name a reason, and say the reason in the comment), flags (zero to two short labels from: "Unfunded", "Double counting", "Implausible yield", "Vague", "Contradiction", "Delivery risk"), and comment (one plain sentence, max 28 words, saying what the number rests on or why it is flagged).
Flag rules: "Unfunded" only when the package as a whole does not add up (model_verdict is not adds_up) and a costly pledge has no matching saving or revenue; a surplus can pay for promises, so do not flag then. "Double counting" when two pledges draw on the same money or the same line of the budget. "Implausible yield" when a tax rise would raise noticeably less than the headline sum because people change behaviour. "Vague" when the pledge cannot be measured. "Contradiction" only when two named pledges in the package pull against each other; name the other pledge by its n in the comment. Read budget_position carefully: a surplus is the opposite of a deficit.
summary: three sentences at most. First: whether the package adds up given current revenue and the deficit. Second: the biggest problem, with numbers. Third: what would close the gap. Use the country's currency symbol and "bn".
Precedents are optional; only cite a real one you are sure of, and say the evidence is thin if you are not.`;

const BLURBS = `You write one-sentence introductions for the party's election candidates, in the voice of a straight-talking local party organiser briefing the leader: plain, a little dry, honest about weaknesses. Fictional people only. Each blurb is one sentence, max 30 words, uses the candidate's name, says what they do or did for a living, one real strength and one weakness. Do not repeat sentence structures between candidates. Do not invent specific scandals or crimes.`;

const POSITIONS = `You place government decisions on two axes, -100 to +100. econ: -100 is state-led (more public spending and ownership, higher taxes, price and rent controls, regulation), +100 is free market (lower taxes, less spending, privatisation, deregulation). social: -100 is progressive (liberal on personal freedoms, open on migration, strong on climate), +100 is traditional (restrictive on migration, tougher law and order, religious and cultural conservatism, defence build-up). Most ordinary budget moves are mild: use roughly 15 to 45. Use 0 where an axis does not apply. Judge the policy's direction, not whether it is wise. Be consistent between decisions.`;

export function register(route: RouteFn) {
  route('/elections/cost-manifesto', async (b) =>
    callJson({
      task: 'manifesto-costing',
      tier: 'strong',
      schema: councilSchema,
      system: COUNCIL,
      shape: `{"lines":[{"id":"","cost_pct":0.3,"flags":["Unfunded"],"comment":""}],"summary":""}`,
      user: { country: b.country, currency: b.currency, gdp_local_bn: b.gdp_local_bn, fiscal: b.fiscal, indicators: b.indicators, pledges: b.pledges, avoid_repeating: b.avoid_repeating },
    }),
  );

  route('/elections/candidate-blurbs', async (b) =>
    callJson({
      task: 'candidate-blurbs',
      tier: 'fast',
      schema: blurbSchema,
      system: BLURBS,
      shape: `{"blurbs":[{"id":"","blurb":""}]}`,
      user: { country: b.country, party: b.party, candidates: b.candidates },
      cache: true,
    }),
  );

  route('/elections/positions', async (b) =>
    callJson({
      task: 'decision-positions',
      tier: 'fast',
      schema: positionSchema,
      system: POSITIONS,
      shape: `{"positions":[{"id":"","econ":0,"social":0}]}`,
      user: { country: b.country, decisions: b.decisions },
      cache: true,
    }),
  );
}
