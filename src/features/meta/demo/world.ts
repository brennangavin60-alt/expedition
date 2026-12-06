/** World set-up, legacy report, AI-run years and career routes for demo mode. */
import { readAnswer } from './conversations';

const first = (s: string) => (s.match(/^.*?[.!?](\s|$)/)?.[0] ?? s).trim();
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;
const pick = <T>(a: T[], n: number): T => a[((n % a.length) + a.length) % a.length];

// ------------------------------------------------------------------ world/enrich

const VOICES: Record<string, { personality: string; voice: string }[]> = {
  other_leader: [
    { personality: 'Combative and quick. Sees every misstep as an opening and keeps a list of promises the government has broken.', voice: 'Sharp, specific, quotes figures back at ministers' },
    { personality: 'Patient, dry, and better with a spreadsheet than a crowd. Never raises a voice, rarely lets go of a point.', voice: 'Measured, precise, fond of the word “actually”' },
    { personality: 'Populist streak and a good ear for a kitchen-table complaint. Impatient with detail.', voice: 'Blunt, plain words, speaks to the camera' },
  ],
  coalition_partner: [{ personality: 'Pragmatic but jealous of the junior partner’s share of the credit. Draws a red line and means it.', voice: 'Careful, formal, says “my party’s position is”' }],
  party_leader: [{ personality: 'Experienced, cautious, protective of the party’s record. Dislikes surprises.', voice: 'Steady, parliamentary register' }],
  rival: [
    { personality: 'Polished, ambitious and patient. Praises you in public and briefs against you in private.', voice: 'Smooth, generous in public, exact in private' },
    { personality: 'Old school and loyal to the members. Blunt, stubborn, trusted by the backbenches.', voice: 'Plain-spoken, folksy, cutting' },
  ],
  colleague: [{ personality: 'Loyal and practical. Knows how every member of the parliamentary party will vote before they do.', voice: 'Warm, conspiratorial, short sentences' }],
  journalist: [
    { personality: 'Forensic and polite. Asks the same question twice if it was dodged, and has read the small print.', voice: 'Short precise questions, quotes your words back' },
    { personality: 'Sharp nose for a gaffe and for the human angle. Suspicious of anything that sounds rehearsed.', voice: 'Blunt, colloquial, likes yes or no questions' },
    { personality: 'Numbers first. Will ask how you pay for it, and then how you pay for that.', voice: 'Calm, technical, presses on costings' },
  ],
};

function redLines(c: { econ?: number; social?: number }): string[] {
  const econ = c.econ ?? 0;
  const social = c.social ?? 0;
  const out: string[] = [];
  if (econ < -20) out.push('No cuts to core welfare rates', 'No privatisation of public services');
  else if (econ > 40) out.push('No rise in corporation tax', 'The deficit must fall every year');
  else if (econ > 15) out.push('No increase in the standard rate of income tax');
  else out.push('No cuts to front-line health and education');
  if (social < -50) out.push('Climate commitments are not negotiable');
  return out.slice(0, 3);
}

export function enrich(b: any) {
  const seen: Record<string, number> = {};
  const characters = (b.characters ?? []).map((c: any) => {
    const list = VOICES[c.role] ?? VOICES.other_leader;
    const v = pick(list, (seen[c.role] = (seen[c.role] ?? -1) + 1));
    return { id: c.id, personality: v.personality, voice: v.voice, red_lines: String(c.id).startsWith('lead-') ? redLines(c) : [] };
  });
  const personas = (b.personas ?? []).map((p: any) => ({
    id: p.id,
    bio: `${p.name} is ${p.age}, ${/^[aeiou]/i.test(p.occupation) ? 'an' : 'a'} ${p.occupation} in ${p.region}. ${p.vote ? `Voted ${String(p.vote).replace(/-/g, ' ')} last time and is not sure about next time. ` : ''}Worries about bills and whether the local services will still be there in five years.`,
  }));
  const pledges =
    b.country?.name === 'Ireland' && b.mode !== 'career'
      ? ['Keep the 12.5% corporation tax rate', 'No new tax on incomes below the higher-rate threshold', 'Protect front-line health and education services', 'Bring the deficit down every year']
      : [];
  return { characters, newspapers: [], factions: [], personas, pledges, backstory: '' };
}

// ------------------------------------------------------------------ legacy

const COMPARE = {
  strong: [
    { leader: 'Seán Lemass', country: 'Ireland', years: '1959–1966', comparison: 'Opened a closed economy to trade and foreign investment. Growth picked up in the early 1960s, though the credit belongs partly to the world economy.' },
    { leader: 'Tage Erlander', country: 'Sweden', years: '1946–1969', comparison: 'Built the welfare state in steps over a very long tenure and kept public finances in order while doing it.' },
  ],
  middling: [
    { leader: 'James Callaghan', country: 'United Kingdom', years: '1976–1979', comparison: 'Governed through an IMF loan and a hard winter of strikes. He lost a confidence vote by a single vote in March 1979 and the election that followed.' },
    { leader: 'Harold Wilson', country: 'United Kingdom', years: '1964–1970, 1974–1976', comparison: 'A pragmatic leader who held a divided party together and left office with the economy’s hardest problems unsolved.' },
  ],
  weak: [
    { leader: 'Herbert Hoover', country: 'United States', years: '1929–1933', comparison: 'Presided over the first years of the Depression and kept to a balanced-budget approach as output fell. He lost the 1932 election heavily.' },
    { leader: 'Fernando de la Rúa', country: 'Argentina', years: '1999–2001', comparison: 'Held on to a failing currency peg while the economy shrank, and resigned in December 2001 amid riots.' },
  ],
};

export function legacy(b: any) {
  const decisions: { year: number; summary: string; score: number; review: string }[] = b.decisions ?? [];
  const inds: { indicator: string; start: number; end: number }[] = b.indicators ?? [];
  const get = (k: string) => inds.find((x) => x.indicator === k) ?? { start: 0, end: 0 };
  const avg = decisions.length ? decisions.reduce((s, d) => s + d.score, 0) / decisions.length : 0;
  const approvals = (b.approval_history ?? []).map((a: any) => a.approval) as number[];
  const meanApp = approvals.length ? approvals.reduce((s, x) => s + x, 0) / approvals.length : 40;
  const gdp = get('gdp_growth');
  const jobs = get('unemployment');
  const debt = get('debt_to_gdp');
  const def = get('deficit');
  const econ = (Math.min(1, Math.max(-1, (jobs.start - jobs.end) / 3)) + Math.min(1, Math.max(-1, (debt.start - debt.end) / 40)) + Math.min(1, Math.max(-1, (def.start - def.end) / 4))) / 3;
  const total = 50 + 40 * avg * 0.5 + (meanApp - 40) * 0.6 + econ * 22;
  const grades: [number, string][] = [[88, 'A'], [78, 'A-'], [70, 'B+'], [62, 'B'], [55, 'B-'], [48, 'C+'], [42, 'C'], [36, 'C-'], [28, 'D']];
  const grade = grades.find(([m]) => total >= m)?.[1] ?? 'F';
  const band = total >= 62 ? 'strong' : total >= 42 ? 'middling' : 'weak';
  const governed = decisions.length > 0;
  const titles = { strong: 'The Steady Reformer', middling: 'The Caretaker', weak: 'The Unlucky Premier' };
  const sorted = [...decisions].sort((a, c) => c.score - a.score);
  const why = (d: { review: string }) => first(d.review) || 'The review did not record a reason.';
  const best = sorted.filter((d) => d.score > 0.03).slice(0, 3).map((d) => ({ summary: `${d.year}: ${d.summary}`, why: why(d) }));
  const worst = [...sorted].reverse().filter((d) => d.score < -0.03).slice(0, 3).map((d) => ({ summary: `${d.year}: ${d.summary}`, why: why(d) }));
  const name = b.player?.name ?? 'The leader';
  const elected = (b.elections ?? []).length;
  const verdict = governed
    ? `${name} led ${b.country} from ${b.start_year} to ${b.end_year}. Over that time unemployment moved from ${jobs.start}% to ${jobs.end}%, debt from ${Math.round(debt.start)}% to ${Math.round(debt.end)}% of GDP and the deficit from ${def.start}% to ${def.end}%. Across ${b.decisions_total ?? decisions.length} decisions the council’s average fit score was ${avg.toFixed(2)} on a scale of minus one to one, and average approval was ${Math.round(meanApp)}%. ${elected ? `${elected} election${elected === 1 ? ' was' : 's were'} contested. ` : ''}${band === 'strong' ? 'The record holds up better than the headlines of the time suggested.' : band === 'middling' ? 'The numbers moved in both directions and the judgement will depend on which ones you weigh most.' : 'The decisions that mattered most did not do what was hoped, and the numbers show it.'}`
    : `${name} reached the rank of ${b.player?.highest_rung ?? 'member'} in ${b.country}. The career was short on government record, so the verdict rests on the climb rather than on what was done with power.`;
  const hist = b.historical_scenario;
  return {
    grade,
    title: governed ? titles[band] : 'The Local Organiser',
    verdict,
    best,
    worst,
    comparisons: COMPARE[band],
    versus_history: hist ? `In reality ${hist.real_leader}’s government ${String(hist.fate ?? '').replace(/^.*?(did|was|lost|saw)/, '$1').replace(/\.$/, '')}. ${jobs.end < (jobs.start + 2) ? 'Unemployment under your government finished lower than in the real outcome.' : 'Unemployment finished higher than the economy’s starting level, as it did in the real outcome.'} History only ran once, so this is a comparison and not a verdict.` : '',
    epitaph: band === 'strong' ? 'They had the chance to shape the country and left a record that can be argued over on the evidence.' : band === 'middling' ? 'They kept the lights on and left the hard questions to their successors.' : 'They governed in hard times and the record shows how hard.',
  };
}

// ------------------------------------------------------------------ memoir (fallback body, used by /ext/meta/memoir in demo mode)

export function memoir(b: any): { chapter: string } {
  const lines: string[] = b.timeline ?? [];
  const name = b.player?.name ?? 'The subject';
  const country = b.country ?? 'the country';
  const paras = [
    `${name} came to office in ${country} at a moment when the arithmetic was against them.`,
    ...lines.slice(0, 6).map((l, i) => `${['In the first year', 'The following year', 'Soon afterwards', 'By then', 'Later', 'In the end'][i] ?? 'Later'}: ${l}.`),
  ];
  return { chapter: paras.join('\n\n') };
}

// ------------------------------------------------------------------ AI government years

export function aiYear(b: any) {
  const gov = b.government ?? {};
  const right = (gov.econ ?? 0) > 10;
  const left = (gov.econ ?? 0) < -10;
  const decisions = right
    ? [
        { summary: 'Hold income tax rates and trim current spending growth', effects: [{ indicator: 'deficit', delta: -0.3, range: [-0.6, -0.1], lag_years: 0 }, { indicator: 'gdp_growth', delta: -0.1, range: [-0.3, 0.1], lag_years: 0 }], group_approval: [{ group: 'business', delta: 2 }, { group: 'public_sector', delta: -2 }], review: 'A small saving at a small cost to services.' },
        { summary: 'Cut red tape for small firms and speed up planning decisions', effects: [{ indicator: 'gdp_growth', delta: 0.1, range: [0, 0.25], lag_years: 1 }], group_approval: [{ group: 'business', delta: 2 }], review: 'A modest gain, slow to show.' },
      ]
    : left
      ? [
          { summary: 'Raise health and education spending and pay for it with a higher top tax rate', effects: [{ indicator: 'deficit', delta: 0.1, range: [-0.2, 0.3], lag_years: 0 }, { indicator: 'gini', delta: -0.2, range: [-0.4, 0], lag_years: 1 }], group_approval: [{ group: 'public_sector', delta: 3 }, { group: 'business', delta: -2 }], review: 'Popular with service users, a cost to higher earners.' },
          { summary: 'Fund a social housing programme', effects: [{ indicator: 'house_prices', delta: -0.3, range: [-0.8, 0], lag_years: 3 }], group_approval: [{ group: 'renters', delta: 3 }], review: 'A slow programme that helps if it is delivered.' },
        ]
      : [
          { summary: 'Pass a cautious budget with small changes to taxes and spending', effects: [{ indicator: 'deficit', delta: -0.1, range: [-0.3, 0.1], lag_years: 0 }], group_approval: [{ group: 'homeowners', delta: 1 }], review: 'Little changes.' },
          { summary: 'Extend support for firms keeping staff on shorter hours', effects: [{ indicator: 'unemployment', delta: -0.1, range: [-0.3, 0], lag_years: 0 }], group_approval: [{ group: 'public_sector', delta: 1 }], review: 'A modest help to jobs.' },
        ];
  return { decisions, headline: `${gov.party ?? 'The Government'} passes a ${right ? 'tight' : left ? 'spending' : 'cautious'} budget` };
}

// ------------------------------------------------------------------ career

const ISSUES = [
  { title: 'Emergency department at the county hospital to close overnight', description: 'The HSE proposes closing the emergency department between 8pm and 8am from March, sending patients 60km to the regional hospital. 22,000 people live inside the catchment area and the local paper has started a petition.', options: [['Fight the closure publicly', 'Popular locally. The party leadership will not like it if the plan is part of a national review.'], ['Ask for a safety review first', 'Looks reasonable and buys time. Campaigners may call it weak.'], ['Support the plan with conditions', 'Accepts the argument on safety, demands extra ambulances. Risky locally.']] },
  { title: 'Wind farm planning application splits a parish', description: 'A developer wants 14 turbines on bog land above the village. Some farmers would receive rent of €15,000 each a year, and a residents’ group says the nearest house would be 600 metres away.', options: [['Back the application', 'Supports renewables and farm income. Neighbours will remember.'], ['Oppose it', 'Popular with those near it. Cuts against party climate policy.'], ['Ask for a community benefit fund', 'A compromise that satisfies few people completely.']] },
  { title: 'Factory announces 340 job losses', description: 'The owner of the town’s largest private employer says it will close the plant in eighteen months. Two other firms in the industrial estate depend on it for orders and the unemployment rate in the town is already over 12%.', options: [['Press for a retention package', 'Visible and popular. A grant may only delay the closure.'], ['Push for retraining on site', 'Practical, and less headline-friendly.'], ['Seek a buyer', 'Works if one exists. Needs help from the IDA.']] },
  { title: 'Bypass promised twice, funding cut again', description: 'The route has been in the county plan since 2002. The Department has dropped it from the capital programme this year, and the council says it cannot afford the €48m cost by itself.', options: [['Campaign to restore it', 'Local credit if it works. Party may ask you to drop it.'], ['Back a cheaper traffic-calming scheme', 'Deliverable and less ambitious.'], ['Accept the delay', 'Safe with the party. Not with drivers.']] },
  { title: 'Primary school in prefabs for the ninth year', description: 'The Board of Management says 190 pupils are in temporary buildings that leak. The Department says a permanent building is on the list and has no date. Parents are planning to march.', options: [['Join the march', 'Visible and cheap. Needs a result to keep the credit.'], ['Press the Minister privately', 'Might work. Voters will not see it.'], ['Offer to chair a parents’ working group', 'Gives people something to do, and you something to report.']] },
];

export function careerIssue(b: any, n: number) {
  const recent: string[] = b.recent_issues ?? [];
  const list = ISSUES.filter((i) => !recent.includes(i.title));
  const issue = pick(list.length ? list : ISSUES, n);
  return { title: issue.title, description: issue.description, options: issue.options.map(([label, detail]) => ({ label, detail })) };
}

export function careerOutcome(b: any) {
  const label = String(b.position?.label ?? b.custom_position ?? 'your position');
  const h = hash(label);
  const r = readAnswer(String(b.custom_position ?? b.position?.detail ?? label));
  const bold = (h % 5) - 2;
  return {
    outcome: `You took your position on "${first(String(b.issue?.title ?? 'the issue'))}". The local paper reported it the next day, and the party’s regional organiser called to ask what you were thinking. It is more likely to be remembered than forgotten.`,
    local_support: Math.max(-6, Math.min(8, bold + (r.delta > 2 ? 2 : 0))),
    party_favour: Math.max(-6, Math.min(5, -bold + 1)),
    media: Math.max(0, Math.min(6, 2 + Math.abs(bold))),
    trust: Math.max(-3, Math.min(3, r.delta > 2 ? 2 : bold < 0 ? -1 : 1)),
  };
}

export function careerPost(b: any) {
  const text = String(b.text ?? '');
  const r = readAnswer(text);
  const reach = Math.max(8, Math.min(90, 30 + r.delta * 4 + (text.includes('?') ? 4 : 0)));
  return {
    reach,
    reception: Math.max(-8, Math.min(8, Math.round(r.delta / 1.5))),
    verdict: r.vague ? 'Reads as a slogan. A number and a place would make it travel further.' : 'Specific enough to be quoted back. That is good and also a risk.',
    deltas: { trust: r.delta > 3 ? 1 : r.delta < -2 ? -1 : 0, competence: r.hasNumber ? 1 : 0, likeability: r.vague ? 0 : 1, recognition: reach > 50 ? 2 : 1 },
    replies: [
      { name: 'Seán Gilmartin', handle: '@seangilmartin', text: r.vague ? 'Lovely words. Which road, which hospital, which year?' : 'At least there is a number to argue with.', stance: r.vague ? 'against' : 'mixed' },
      { name: 'Clodagh Reidy', handle: '@clodaghreidy', text: 'Agree with this. Nobody else is saying it where I live.', stance: 'for' },
      { name: 'Michael Tiernan', handle: '@mtiernan_', text: 'Every politician says this a year before an election.', stance: 'against' },
      { name: 'Ailbhe Conroy', handle: '@ailbheconroy', text: 'Interested. Send us the detail.', stance: 'mixed' },
    ],
  };
}

const CAREER_EVENTS = [
  { title: 'The party leader asks you to defend the budget on local radio', description: 'A senior minister has pulled out of a morning programme in your region. The party’s press office wants you to defend a cut to home help hours, and listeners will phone in.', choices: [{ label: 'Do the interview and defend it', detail: 'Pleases the leadership and risks your local standing.', effects: { party_favour: 6, local_support: -5, media: 5, funds: 0, trust: -1, competence: 1, likeability: -1 } }, { label: 'Go on, and say you want changes', detail: 'Honest and risky with head office.', effects: { party_favour: -4, local_support: 4, media: 6, funds: 0, trust: 2, competence: 0, likeability: 2 } }, { label: 'Decline politely', detail: 'Safe. Someone else will do it.', effects: { party_favour: -2, local_support: 0, media: -1, funds: 0, trust: 0, competence: 0, likeability: 0 } }] },
  { title: 'A rival briefs against you in the party newsletter', description: 'A councillor from the neighbouring ward has told the regional paper that you have “never won an election for anything.” Members are talking about it at branch meetings.', choices: [{ label: 'Answer in the same paper', detail: 'Shows you are not hiding. Keeps the story going.', effects: { party_favour: -2, local_support: 3, media: 6, funds: 0, trust: 0, competence: 1, likeability: -2 } }, { label: 'Ignore it and canvass', detail: 'Lets your record do the answering.', effects: { party_favour: 1, local_support: 4, media: 0, funds: -2, trust: 1, competence: 0, likeability: 1 } }, { label: 'Ask for a meeting', detail: 'Private, grown up and may go nowhere.', effects: { party_favour: 3, local_support: 0, media: 0, funds: 0, trust: 1, competence: 0, likeability: 0 } }] },
  { title: 'A local business offers to fund your campaign', description: 'A builder who employs 60 people offers €8,000 and asks nothing, except that you “remember who helped.” Your agent says it is legal and common.', choices: [{ label: 'Take it and declare it', detail: 'Funds your next campaign. Some will say it is not clean.', effects: { party_favour: 0, local_support: 1, media: 0, funds: 8, trust: -2, competence: 0, likeability: 0 } }, { label: 'Decline', detail: 'Clean, and money is tight.', effects: { party_favour: 0, local_support: 1, media: 1, funds: 0, trust: 3, competence: 0, likeability: 1 } }, { label: 'Take half and cap donations', detail: 'A compromise people will remember.', effects: { party_favour: 0, local_support: 0, media: 0, funds: 4, trust: 0, competence: 1, likeability: 0 } }] },
];

export function careerEvent(_b: any, n: number) {
  return pick(CAREER_EVENTS, n);
}
