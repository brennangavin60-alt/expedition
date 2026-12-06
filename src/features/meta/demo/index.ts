/**
 * Demo mode: every AI route the game calls, answered from pre-written text with no network.
 * The content is written for Ireland, 2008 to 2012. Where a route has no recording for the
 * situation (another country, an unknown event kind) this returns undefined and the caller's own
 * offline fallback is used, so the game keeps working either way.
 */
import { EVENT_KINDS } from '../../../game/gov';
import { conversationScore, conversationTurn } from './conversations';
import { pickEvent, type DemoEvent } from './events';
import { electionFlavour, frontPages, socialPosts, whatOf } from './flavour';
import { GENERIC, TOPICS, type Dir, type Template } from './reviews';
import { aiYear, careerEvent, careerIssue, careerOutcome, careerPost, enrich, legacy } from './world';

const counters = new Map<string, number>();
const next = (key: string) => {
  const n = counters.get(key) ?? 0;
  counters.set(key, n + 1);
  return n;
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const r2 = (v: number) => Math.round(v * 100) / 100;
const isIreland = (b: any) => (b?.context?.country ?? b?.country) === 'Ireland' || b?.country?.name === 'Ireland';

// ------------------------------------------------------------------ events

function events(b: any) {
  const year = Number(b.context?.year) || 0;
  const wanted: { kind: string; label?: string }[] = b.events ?? [];
  const ireland = isIreland(b);
  const used = new Set<DemoEvent>();
  const out: { kind: string; title: string; description: string; choices: { label: string; detail: string }[] }[] = [];
  for (let i = 0; i < wanted.length; i++) {
    const k = wanted[i].kind;
    let ev = ireland ? pickEvent(year, k, used) : undefined;
    if (!ev) {
      const def = EVENT_KINDS.find((x) => x.kind === k);
      if (def) ev = { title: def.fallback.title, description: def.fallback.description, choices: def.fallback.choices };
    }
    if (!ev) {
      // an unknown kind (a story beat) cannot be written from here; the game's own text is used if it is the last
      if (i === wanted.length - 1) continue;
      return undefined;
    }
    out.push({ kind: k, title: ev.title, description: ev.description, choices: ev.choices.map(([label, detail]) => ({ label, detail })) });
  }
  return out.length ? { events: out } : undefined;
}

// ------------------------------------------------------------------ decisions

const BUDGET_PCT = /(\d+(?:\.\d+)?)%\s*→\s*(\d+(?:\.\d+)?)%/;
const AMOUNT = /(?:€|£|\$)?\s?(\d+(?:\.\d+)?)\s*(bn|billion|m\b|million)/i;
const TAX_TOPICS = new Set(['corp', 'income', 'vat']);

function core(summary: string) {
  return summary.replace(/^Response to "[^"]*":\s*/i, '').split(/:\s/)[0];
}

function topicOf(summary: string) {
  const s = summary.toLowerCase();
  return TOPICS.find((t) => t.match.test(s));
}

function directionOf(topicId: string | undefined, summary: string): Dir {
  const c = core(summary).toLowerCase();
  if (topicId === 'banks') return /fail|burn|bondholders|haircut|wind down|no guarantee|deposits only/.test(c) ? 'down' : 'up';
  if (topicId === 'imf') return /refus|reject|default|go it alone|no support|no help|ride|wait|hold the line/.test(c) ? 'down' : 'up';
  if (/\b(cut|reduce|lower|slash|freeze|scrap|abolish|trim|axe|end|withdraw|demolish|stand firm|impose the cuts|halt|delay|postpone)\b/.test(c)) return 'down';
  if (/\b(ignore|hold back|do nothing|accept the delay|decline|say nothing)\b/.test(c)) return 'down';
  return 'up';
}

function scaleOf(summary: string, gdpBn: number): number {
  const m = summary.match(BUDGET_PCT);
  if (m) {
    const d = Math.abs(Number(m[2]) - Number(m[1]));
    return clamp(/of GDP/.test(summary) ? d / 0.8 : d / 3, 0.4, 2.2);
  }
  const a = summary.match(AMOUNT);
  if (a) {
    const bn = /^m/i.test(a[2]) ? Number(a[1]) / 1000 : Number(a[1]);
    return clamp(((bn / Math.max(1, gdpBn)) * 100) / 0.8, 0.35, 2.2);
  }
  return 0.9;
}

function amountBn(summary: string): number | null {
  const a = summary.match(AMOUNT);
  if (!a) return null;
  return /^m/i.test(a[2]) ? Number(a[1]) / 1000 : Number(a[1]);
}

function review(d: { summary: string; source?: string }, gdpBn: number) {
  const topic = topicOf(d.summary);
  const dir = directionOf(topic?.id, d.summary);
  const t: Template = topic ? topic[dir] : GENERIC[dir];
  const scale = scaleOf(d.summary, gdpBn);
  // the engine costs taxes and spending mechanically, so only balance-sheet topics carry deficit effects here
  const balanceSheet = topic?.id === 'banks' || topic?.id === 'imf';
  const effects = t.effects
    .filter((x) => balanceSheet || (x.indicator !== 'deficit' && x.indicator !== 'debt_to_gdp'))
    .map((x) => {
      const delta = r2(x.delta * scale);
      const lo = r2(x.range[0] * scale);
      const hi = r2(x.range[1] * scale);
      return { indicator: x.indicator, delta, range: [Math.min(lo, hi, delta), Math.max(lo, hi, delta)] as [number, number], lag_years: x.lag_years };
    });
  const isTax = !!topic && TAX_TOPICS.has(topic.id);
  const sign = isTax ? (dir === 'up' ? -1 : 1) : dir === 'up' ? 1 : -1;
  const bn = amountBn(d.summary);
  const cost = d.source === 'budget' ? 0 : r2(sign * (bn ?? (gdpBn * 0.0025 * scale)));
  const budgetNote = d.source === 'budget' ? ' The budget arithmetic is already counted by the model, so this review covers the effects it cannot see.' : '';
  return {
    summary: d.summary,
    precedents: t.precedents,
    effects,
    group_approval: t.group_approval.map((x) => ({ group: x.group, delta: r2(clamp(x.delta * Math.min(1.4, 0.7 + scale * 0.3), -10, 10)) })),
    confidence: t.confidence,
    review: `${t.review}${budgetNote}`,
    winners: t.winners,
    losers: t.losers,
    fiscal_cost_bn: cost,
    score: t.score,
    _topic: topic?.id,
    _dir: dir,
  };
}

function analyse(b: any) {
  const gdpBn = Number(b.gdp_local_bn) || 275;
  const decisions: { summary: string; source?: string }[] = b.decisions ?? [];
  if (!decisions.length) return undefined;
  const n = next('analyse');
  const rs = decisions.map((d) => review(d, gdpBn));
  const ind = b.context?.indicators ?? {};
  const opp = b.opposition_leader as { id?: string; name?: string } | undefined;
  const first = whatOf(decisions[0].summary);
  const head = (b.context?.titles?.headOfGov as string | undefined) ?? 'The Prime Minister';
  const unemp = typeof ind.unemployment === 'number' ? ind.unemployment.toFixed(1) : '';
  const def = typeof ind.deficit === 'number' ? ind.deficit.toFixed(1) : '';
  const consolidating = rs.filter((r) => (r._topic && TAX_TOPICS.has(r._topic) ? r._dir === 'up' : r._dir === 'down')).length >= rs.length / 2;

  const headlines = consolidating
    ? [`Government ${first.verb} ${first.what} in bid to narrow the gap`, `${decisions.length} measures signed: who pays and who gets spared`, 'Markets watch for a credible path as the package passes']
    : [`Government ${first.phrase ? 'backs' : first.verb} ${first.what} despite pressure on the public finances`, `Ministers defend ${first.what} as the borrowing figures rise`, 'A package for growth, with the bill left for later'];

  const attackLines = [
    `${first.what[0].toUpperCase()}${first.what.slice(1)} is the latest in a line of decisions that ask ordinary families to pay for the Government’s mistakes. Unemployment is ${unemp}% and the deficit is ${def}% of GDP. That is a reaction, not a plan.`,
    `${head} calls this tough but fair. It is neither. Nobody on the Government benches has said who pays for ${first.what}, or what happens to the people it leaves behind.`,
    `This package has no jobs in it. Unemployment is ${unemp}% and the Government’s answer is ${first.what}. People are not asking for another announcement.`,
  ];
  const alt = consolidating
    ? 'We would make the adjustment over a longer period, protect front-line services and look first at the cost of the banks.'
    : 'We would fund it by finding savings in administration and delaying the projects that cannot start this year.';

  const brokenPledges: string[] = [];
  for (const p of (b.pledges ?? []) as string[]) {
    const lp = p.toLowerCase();
    const hit = rs.some((r) => {
      if (r._topic === 'corp' && r._dir === 'up' && /corporat|12\.5/.test(lp)) return true;
      if (r._topic === 'income' && r._dir === 'up' && /income tax|tax on income|higher-rate|higher rate/.test(lp)) return true;
      if (r._topic === 'vat' && r._dir === 'up' && /vat/.test(lp)) return true;
      if ((r._topic === 'health' || r._topic === 'education') && r._dir === 'down' && /front-line|health|education/.test(lp)) return true;
      return false;
    });
    if (hit) brokenPledges.push(p);
  }

  const leakIdx = rs.findIndex((r) => (r._topic === 'health' || r._topic === 'education') && r._dir === 'down');
  const leak =
    leakIdx >= 0
      ? {
          decision_index: leakIdx,
          title: rs[leakIdx]._topic === 'health' ? 'Memo warns of ward closures after health cut' : 'Memo warns of larger classes after education cut',
          story: rs[leakIdx]._topic === 'health' ? 'A Department note seen by the press says the saving can only be made by closing beds and freezing posts. The Minister says no decisions have been made.' : 'A Department note seen by the press says the saving means fewer teaching posts and larger classes from September. The Minister says no decisions have been made.',
          severity: 2,
        }
      : null;

  return {
    decisions: rs.map(({ _topic, _dir, ...rest }) => rest),
    headlines,
    opposition_attack: attackLines[n % attackLines.length],
    opposition_alternative: alt,
    advisor_comments: consolidating
      ? { finance: 'The saving is real but smaller than the forecast, because receipts keep falling short. Expect to be back here next year.', social: 'The people with least slack carry the most. Lower-income households and young people on the dole will feel it first.', party_whip: 'The backbenches took it better than expected. The constituency clinics will be harder.' }
      : { finance: 'All of this is borrowed. Investors will ask how it is paid for, and so will we.', social: 'It reaches the people it is aimed at, slowly. The benefit will take a year or two to show.', party_whip: 'Popular in the party. The question at the next meeting will be where the money comes from.' },
    broken_pledges: brokenPledges,
    leak,
    memory_notes: opp?.id ? [{ character_id: opp.id, note: `Attacked the package on ${first.what}` }] : [],
  };
}

// ------------------------------------------------------------------ preflight

const SPEND_WORDS: [string, RegExp][] = [
  ['health', /health|hospital|hse/],
  ['education', /educat|school|universit|student/],
  ['housing', /hous|rent|homes/],
  ['defence', /defence|army|military/],
  ['welfare', /welfare|pension|dole|benefit|jobseeker/],
  ['infrastructure', /infrastructure|road|rail|metro|broadband/],
  ['climate', /climate|carbon|renewable|retrofit|insulat/],
];

function parseText(text: string, gdpBn: number, budget: any) {
  const parts = text
    .split(/\n+|(?<=[.;])\s+/)
    .map((x) => x.trim().replace(/[.;]$/, ''))
    .filter((x) => x.length > 3)
    .slice(0, 6);
  return parts.map((p) => {
    const s = p.toLowerCase();
    const dir = directionOf(topicOf(p)?.id, p);
    const budgetChanges: { key: string; value: number }[] = [];
    const taxTo = s.match(/(corporat\w*|income|top|vat)[^.]*?\bto\s+(\d+(?:\.\d+)?)\s*%/);
    if (taxTo) {
      const key = /corporat/.test(taxTo[1]) ? 'corporate_tax' : /vat/.test(taxTo[1]) ? 'vat' : 'income_tax';
      budgetChanges.push({ key, value: Number(taxTo[2]) });
    }
    const amt = amountBn(p);
    const spendKey = SPEND_WORDS.find(([, re]) => re.test(s))?.[0];
    if (!taxTo && spendKey && amt && budget?.spending) {
      const pct = (amt / Math.max(1, gdpBn)) * 100;
      const cur = Number(budget.spending[spendKey]) || 0;
      budgetChanges.push({ key: spendKey, value: r2(Math.max(0, cur + (dir === 'down' ? -pct : pct))) });
    }
    return { summary: p.charAt(0).toUpperCase() + p.slice(1), direction: r2(dir === 'down' ? 0.3 : -0.2), cost_bn: budgetChanges.length ? 0 : amt ? (dir === 'down' ? -amt : amt) : 0, budget_changes: budgetChanges };
  });
}

function preflight(b: any) {
  const gdpBn = Number(b.gdp_local_bn) || 275;
  const pre = ((b.prewritten_decisions ?? []) as { summary: string; source?: string }[]).map((d) => ({ summary: d.summary, direction: 0, cost_bn: 0, budget_changes: [] as { key: string; value: number }[] }));
  const typed = typeof b.free_text === 'string' && b.free_text.trim() ? parseText(b.free_text, gdpBn, b.current_budget) : [];
  const all = [...pre.map((d) => ({ ...d, direction: d.summary.match(/^(Raise|Increase)/) ? -0.2 : d.summary.match(/^Cut/) ? 0.2 : 0 })), ...typed];
  const rs = all.map((d) => ({ d, t: topicOf(d.summary), dir: directionOf(topicOf(d.summary)?.id, d.summary) }));
  const taxUp = rs.some((x) => x.t && TAX_TOPICS.has(x.t.id) && x.dir === 'up');
  const cutsServices = rs.some((x) => x.t && ['health', 'education', 'welfare', 'pay'].includes(x.t.id) && x.dir === 'down');
  const consolidating = taxUp || cutsServices;
  const greenCut = rs.some((x) => x.t?.id === 'climate' && x.dir === 'down');
  const ind = b.context?.indicators ?? {};

  const advisors = consolidating
    ? {
        finance: `This narrows the gap, but with the deficit at ${typeof ind.deficit === 'number' ? ind.deficit.toFixed(1) : 'this'}% of GDP and receipts still falling short, treat the saving as a ceiling, not a floor.`,
        social: 'The burden falls on lower-income households and on public sector workers. Anyone on welfare or on the dole has the least room to absorb it.',
        party_whip: 'Backbenchers will accept cuts in principle. In their own constituencies they will ask for exceptions, and a handful may abstain.',
      }
    : {
        finance: 'Every euro of this is borrowed. The markets are watching the borrowing path and a package that adds to it will cost more to finance.',
        social: 'It helps the people it is aimed at, but slowly, and some of the benefit will go to people who did not need it.',
        party_whip: 'It will be popular in the party. The questions will be about how it is paid for, and who is asked to wait.',
      };
  const coalition = ((b.coalition_partners ?? []) as { party_id: string; name: string }[]).map((p) => {
    const id = p.party_id;
    if (/green/.test(id)) return { party_id: id, demand: 'Wants the climate programme protected and a stronger carbon price before it will back further cuts.', red_line_breached: greenCut };
    if (/pd|progressive/.test(id)) return { party_id: id, demand: 'Wants no rise in income tax or corporation tax, and deeper cuts to current spending instead.', red_line_breached: taxUp && rs.some((x) => x.t?.id === 'corp' || x.t?.id === 'income') };
    return { party_id: id, demand: 'Wants a say on the detail and a named minister for each commitment.', red_line_breached: false };
  });
  const party_stances: Record<string, 'yes' | 'no' | 'abstain'> = {};
  for (const p of (b.parliament ?? []) as { id: string; governing: boolean; econ: number }[]) {
    if (p.governing) party_stances[p.id] = 'yes';
    else if (consolidating) party_stances[p.id] = p.econ > 20 ? 'abstain' : 'no';
    else party_stances[p.id] = p.econ > 20 ? 'no' : p.econ < -20 ? 'abstain' : 'no';
  }
  return { decisions: all, advisors, coalition, party_stances };
}

// ------------------------------------------------------------------ router

/** Returns the recorded answer for a route, or undefined when there is none. Bodies are never retained. */
export function resolveDemo(path: string, body: any): unknown | undefined {
  const p = path.replace(/^\/ext\/(people|meta|parliament|economy|elections|media|world)\//, (_m, x) => `/${x}/`);
  try {
    switch (p) {
      case '/world/enrich':
        return isIreland(body) ? enrich(body) : undefined;
      case '/people/events':
      case '/gov/events':
        return events(body);
      case '/gov/preflight':
        return preflight(body);
      case '/gov/analyse':
        return analyse(body);
      case '/flavour/frontpages':
        return isIreland(body) ? frontPages(body, next('front')) : undefined;
      case '/flavour/social':
        return isIreland(body) ? socialPosts(body, next('social')) : undefined;
      case '/flavour/election':
        return electionFlavour(body);
      case '/conversation/turn':
        return isIreland(body) ? conversationTurn(body, next('turn')) : undefined;
      case '/conversation/score':
        return isIreland(body) ? conversationScore(body) : undefined;
      case '/legacy':
        return legacy(body);
      case '/gov/ai-year':
        return aiYear(body);
      case '/career/issue':
        return isIreland(body) ? careerIssue(body, next('issue')) : undefined;
      case '/career/issue-outcome':
        return careerOutcome(body);
      case '/career/post':
        return careerPost(body);
      case '/career/event':
        return isIreland(body) ? careerEvent(body, next('cevent')) : undefined;
      default:
        return undefined;
    }
  } catch (e) {
    console.warn('[demo] no answer for', path, e);
    return undefined;
  }
}
