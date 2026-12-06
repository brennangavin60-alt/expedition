import type { GameEvent, GroupKey, Indicators } from '../../../shared/types';
import { INDICATOR_META } from '../../../shared/types';
import { clamp, makeRng, round } from '../../engine/rng';
import { leaderOf, rivals } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { diff, extraEventKinds, type EventKindDef } from '../../game/systems';
import { advanceDelivery } from './delivery';
import type { Beat, DirectorState, Storyline } from './types';

export function initDirector(s: GameState): DirectorState {
  const d = (s.sys.director ??= { v: 1, storylines: [], beats: [], history: [], usedCallbacks: [], preparedYear: s.year - 1, coalition: [] }) as DirectorState;
  d.storylines ??= [];
  d.beats ??= [];
  d.history ??= [];
  d.usedCallbacks ??= [];
  d.coalition ??= [];
  return d;
}
export const directorOf = (s: GameState): DirectorState => (s.sys.director as DirectorState | undefined) ?? initDirector(s);

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

function story(d: DirectorState, id: string, make: () => Storyline): Storyline {
  let st = d.storylines.find((x) => x.id === id);
  if (!st) {
    st = make();
    d.storylines.push(st);
  }
  return st;
}

/** Names of past choices, newest last, for the writer to refer to. */
export function pastChoices(s: GameState): string[] {
  const out = s.decisions.filter((d) => d.source !== 'budget' || /Raise|Cut|Increase/.test(d.summary)).slice(-8).map((d) => `${d.year}: ${d.summary}`);
  for (const ev of s.events.slice(-6)) if (ev.resolved && ev.resolved.choice !== 'none') out.push(`${ev.year}: answered "${ev.title}" with "${ev.resolved.text}"`);
  return out.slice(-12);
}

/**
 * Runs the story layer for the year about to be played: delivery problems come due, storylines
 * advance and beats are queued. Idempotent per year, so any caller may invoke it.
 */
export function prepareYear(s: GameState) {
  if (s.phase !== 'government') return;
  const d = initDirector(s);
  if (d.preparedYear >= s.year) return;
  d.preparedYear = s.year;
  d.beats = d.beats.filter((b) => b.year >= s.year - 1);
  const year = s.year;
  const rng = makeRng(s.seed, `director-${year}`);
  const level = diff(s).events;

  d.coalition.push({ year, value: s.gov.coalitionStability });
  d.coalition = d.coalition.slice(-8);

  const beats: Beat[] = [...advanceDelivery(s, year)];
  for (const b of beats) {
    story(d, b.storyId, () => ({ id: b.storyId, kind: 'delivery', title: b.hint.title, summary: b.hint.title, stage: 1, startedYear: year, lastBeatYear: year, active: true, ref: b.storyId }));
  }

  const storyBeats: Beat[] = [];
  const rival = rivalBeat(s, d, year, rng);
  if (rival) storyBeats.push(rival);
  const sc = scandalBeat(s, d, year, rng, level);
  if (sc) storyBeats.push(sc);
  const co = coalitionBeat(s, d, year);
  if (co) storyBeats.push(co);
  const cb = callbackBeat(s, d, year, rng, level);
  if (cb) storyBeats.push(cb);

  // delivery problems come first; at most one story beat a year unless it is a slow year
  storyBeats.sort((a, b) => b.weight - a.weight);
  d.beats.push(...beats.sort((a, b) => b.weight - a.weight).slice(0, 1), ...storyBeats.slice(0, 1));
  // storylines that have run their course close
  for (const st of d.storylines) if (st.active && year - st.lastBeatYear > 4) st.active = false;
}

// ------------------------------------------------------------------ rival's rise

function rivalBeat(s: GameState, d: DirectorState, year: number, rng: ReturnType<typeof makeRng>): Beat | null {
  const list = rivals(s).sort((a, b) => b.ambition - a.ambition);
  const r = list[0];
  if (!r || !s.gov.inPower) return null;
  // the director keeps a rival's ambition rising while the leader is unpopular
  if (rng.chance(0.55)) r.ambition = clamp(r.ambition + (s.approval < 45 ? 4 : s.approval > 58 ? -3 : 1), 0, 100);
  // thresholds differ from run to run, so the rise starts at a different time
  const shift = makeRng(s.seed, 'rival-shift').int(-4, 12);
  const a = r.ambition - shift;
  const reached = a >= 80 ? 3 : a >= 65 ? 2 : a >= 50 ? 1 : 0;
  const st = story(d, `story-rival-${r.id}`, () => ({ id: `story-rival-${r.id}`, kind: 'rival', title: `${r.name}'s rise`, summary: `${r.name} is quietly building support.`, stage: 0, startedYear: year, lastBeatYear: year - 1, active: true, ref: r.id }));
  // one step at a time and never in the first year, so the rise is slow
  if (reached <= st.stage || year - st.lastBeatYear < 2 || s.gov.yearsInPower < 1 || !rng.chance(0.7)) return null;
  const stage = st.stage + 1;
  st.stage = stage;
  st.lastBeatYear = year;
  st.active = true;
  st.summary = [``, `${r.name} is making speeches about "renewal".`, `${r.name} will not rule out a challenge.`, `${r.name} has the numbers to move against you.`][stage];
  const hints = [
    null,
    { title: `${r.name} talks up the party's future`, description: `${r.name}, ${r.title}, gave a speech on "renewal" without once mentioning the leader. Backbenchers noticed.` },
    { title: `${r.name} refuses to rule out a challenge`, description: `Asked three times on the radio whether they would back the leader at the next vote, ${r.name} said "that is a matter for colleagues". Two ministers have been seen at their house.` },
    { title: `Backbenchers urge ${r.name} to stand`, description: `A group of MPs has told ${r.name} they will support a leadership bid if approval does not recover. The whips are counting.` },
  ] as const;
  const h = hints[stage]!;
  return {
    id: `beat-${st.id}-${stage}`,
    year,
    storyId: st.id,
    kind: 'rival',
    eventKind: 'story_rival',
    label: 'Developing story: a rival',
    severity: stage >= 3 ? 'major' : 'minor',
    facts: [
      `Rival: ${r.name}, ${r.title}; ambition ${Math.round(r.ambition)}/100, stage ${stage} of 3 in a slow rise since ${st.startedYear}`,
      `Personality: ${r.personality}`,
      `Leader's approval is ${Math.round(s.approval)}% after ${s.gov.yearsInPower} year(s) in power`,
      ...pastChoices(s).slice(-2).map((c) => `A choice the rival can point to: ${c}`),
    ],
    hint: { ...h, choices: [['Bring them into cabinet', 'Give them a bigger job and tie them to your success.'], ['Face them down', 'Challenge them to say it publicly and call the bluff.'], ['Ignore it', 'Say nothing and let the story die on its own.']] },
    shock: {},
    unity: -2 * stage,
    trust: -1,
    weight: stage + 0.5,
  };
}

// ------------------------------------------------------------------ scandal that grows

function scandalBeat(s: GameState, d: DirectorState, year: number, rng: ReturnType<typeof makeRng>, level: number): Beat | null {
  const sources = [
    ...s.scandals.map((x) => ({ id: x.id, year: x.year, title: x.title, story: x.story, severity: x.severity, handled: '' })),
    ...s.events
      .filter((e) => e.kind === 'corruption_scandal' && e.resolved)
      .map((e) => ({ id: e.id, year: e.year, title: e.title, story: e.description, severity: e.resolved!.choice === 'c2' ? 3 : 2, handled: e.resolved!.text })),
  ];
  for (const src of sources) {
    const age = year - src.year;
    if (age < 1 || age > 3) continue;
    const st = story(d, `story-scandal-${src.id}`, () => ({ id: `story-scandal-${src.id}`, kind: 'scandal', title: src.title, summary: 'The story has not gone away.', stage: 0, startedYear: src.year, lastBeatYear: src.year, active: true, ref: src.id }));
    if (st.stage >= 2 || st.lastBeatYear >= year) continue;
    const protectHit = /sack|resign|independent|inquiry/i.test(src.handled) ? -0.2 : 0;
    const p = clamp((0.3 + 0.15 * src.severity + protectHit + (src.handled && /back|defend|deny/i.test(src.handled) ? 0.3 : 0)) * level, 0.05, 0.95);
    if (!rng.chance(p)) continue;
    st.stage += 1;
    st.lastBeatYear = year;
    st.active = true;
    st.summary = st.stage === 1 ? `New details emerge about "${src.title}".` : `An official report on "${src.title}" is due.`;
    const last = st.stage === 2;
    return {
      id: `beat-${st.id}-${st.stage}`,
      year,
      storyId: st.id,
      kind: 'scandal',
      eventKind: 'story_scandal',
      label: 'Developing story: a scandal',
      severity: last ? 'major' : 'minor',
      facts: [
        `Original scandal (${src.year}, ${age} year(s) ago): ${src.title}. ${src.story}`,
        src.handled ? `How the player handled it: ${src.handled}` : 'The player never fully answered it',
        last ? 'This is the report or inquiry stage: new findings land' : 'This is a follow-up: a fresh leak or witness, not a repeat of the first story',
      ],
      hint: {
        title: last ? `Inquiry into "${src.title.slice(0, 48)}" reports` : `New questions over "${src.title.slice(0, 52)}"`,
        description: last ? `${WORDS[Math.min(6, age)] ? cap(WORDS[Math.min(6, age)]) : 'Some'} year${age === 1 ? '' : 's'} on, the official inquiry has reported. It criticises the process and names those who knew.` : `A second source has given reporters documents that were not in the first story. Opposition parties want ministers to explain what they knew.`,
        choices: [['Publish everything', 'Release all documents and take the hit now.'], ['Stand by the account', 'Repeat the original explanation and refuse to add to it.'], ['Offer a resignation', 'Let someone take responsibility and move on.']],
      },
      shock: {},
      scandal: last ? 2 : 1,
      trust: last ? -3 : -1.5,
      weight: last ? 2.2 : 1.4,
    };
  }
  return null;
}

// ------------------------------------------------------------------ coalition patience

function coalitionBeat(s: GameState, d: DirectorState, year: number): Beat | null {
  if (s.gov.governing.length < 2 || !s.gov.governing.includes(s.playerPartyId)) return null;
  const partnerId = s.gov.governing.find((id) => id !== s.playerPartyId)!;
  const party = s.parties.find((p) => p.id === partnerId);
  if (!party) return null;
  const hist = d.coalition;
  const now = s.gov.coalitionStability;
  const earlier = hist.length >= 3 ? hist[hist.length - 3].value : hist[0]?.value ?? now;
  const trend = now - earlier;
  const stage = now < 30 ? 3 : now < 45 ? 2 : now < 65 && trend <= -6 ? 1 : 0;
  const st = story(d, `story-coalition-${partnerId}`, () => ({ id: `story-coalition-${partnerId}`, kind: 'coalition', title: `${party.name} loses patience`, summary: `${party.name} is growing restless in government.`, stage: 0, startedYear: year, lastBeatYear: year - 1, active: true, ref: partnerId }));
  if (now > 75 && st.stage > 0) {
    st.stage = 0;
    st.active = false;
    return null;
  }
  if (stage <= st.stage) return null;
  st.stage = stage;
  st.lastBeatYear = year;
  st.active = true;
  st.summary = [``, `${party.name} says it is "reviewing its position".`, `${party.name} has set conditions for staying.`, `${party.name} is close to walking out.`][stage];
  const leader = leaderOf(s, partnerId);
  const who = leader ? `${leader.name}, ${leader.title}` : `the leader of ${party.name}`;
  const hints = [
    null,
    { title: `${party.name} "reviewing its position" in government`, description: `${who} told party members that the coalition programme is "not being delivered". Ministers from the party are keeping their diaries clear.` },
    { title: `${party.name} sets conditions for staying in government`, description: `${who} has sent the leader a list of demands, with a deadline before the next budget. Nobody in government expects all of them to be met.` },
    { title: `${party.name} close to leaving coalition`, description: `${who} has called a special party meeting. Several members want out before the next election. The government's majority depends on the result.` },
  ] as const;
  return {
    id: `beat-${st.id}-${stage}`,
    year,
    storyId: st.id,
    kind: 'coalition',
    eventKind: 'story_coalition',
    label: 'Developing story: the coalition',
    severity: stage >= 3 ? 'crisis' : stage === 2 ? 'major' : 'minor',
    facts: [
      `Partner: ${party.name}, led by ${who}`,
      `Coalition stability: ${Math.round(now)}/100, ${trend < 0 ? 'down' : 'up'} ${Math.abs(Math.round(trend))} over two years`,
      ...(leader?.redLines?.length ? [`Their red lines: ${leader.redLines.join('; ')}`] : []),
      ...pastChoices(s).slice(-2).map((c) => `A choice they resent: ${c}`),
    ],
    hint: { ...hints[stage]!, choices: [['Meet their demands', 'Give ground on their list and accept the cost with your own party.'], ['Offer a joint review', 'Set up a joint working group to buy time.'], ['Call their bluff', 'Say the programme stands and dare them to leave.']] },
    shock: {},
    coalition: -3 * stage,
    weight: stage + 0.8,
  };
}

// ------------------------------------------------------------------ an old decision comes back

function callbackBeat(s: GameState, d: DirectorState, year: number, rng: ReturnType<typeof makeRng>, level: number): Beat | null {
  if (!rng.chance(clamp(0.36 * level, 0.1, 0.55))) return null;
  if (d.history.some((h) => h.kind === 'story_callback' && year - h.year < 2)) return null;
  const cands = s.decisions
    .filter((x) => year - x.year >= 2 && year - x.year <= 5 && !d.usedCallbacks.includes(x.id))
    .map((x) => {
      const gmag = x.group_approval.reduce((t, g) => t + Math.abs(g.delta), 0);
      const sal = Math.abs(x.score) * 2 + Math.min(1.5, Math.abs(x.fiscal_cost_bn) / 2) + Math.min(1, gmag / 12) + (x.source === 'budget' ? 0 : 0.4);
      return { x, sal };
    })
    .filter((c) => c.sal >= 0.7)
    .sort((a, b) => b.sal - a.sal);
  if (!cands.length) return null;
  const top = cands.slice(0, 3);
  const { x } = top[Math.floor(rng.next() * top.length)];
  d.usedCallbacks.push(x.id);
  const ago = year - x.year;
  const items = s.pipeline.filter((p) => p.decisionId === x.id && p.realised !== undefined);
  const outcomes = items.map((p) => `${INDICATOR_META[p.indicator].label} ${p.realised! >= 0 ? '+' : ''}${p.realised} (${p.landsYear})`);
  const good = items.reduce((t, p) => t + Math.sign(p.realised!) * INDICATOR_META[p.indicator].good * Math.min(1, Math.abs(p.realised!) / 0.5), 0) + x.score;
  const positive = good >= 0;
  const groups: Partial<Record<GroupKey, number>> = {};
  for (const g of x.group_approval) {
    if (g.delta > 0) groups[g.group] = positive ? round(g.delta * 0.2, 1) : round(-Math.abs(g.delta) * 0.3, 1);
    else if (g.delta < 0 && positive) groups[g.group] = round(g.delta * 0.1, 1);
  }
  const st: Storyline = { id: `story-callback-${x.id}`, kind: 'callback', title: `Old decision: ${x.summary.slice(0, 60)}`, summary: `${cap(WORDS[ago])} years on, "${x.summary.slice(0, 70)}" is being judged.`, stage: 1, startedYear: x.year, lastBeatYear: year, active: true, ref: x.id };
  d.storylines.push(st);
  const said = lowerFirst(x.summary.replace(/^Response to "[^"]*": /, '').replace(/\s*\([^)]*\)/g, '').trim());
  return {
    id: `beat-${st.id}`,
    year,
    storyId: st.id,
    kind: 'callback',
    eventKind: 'story_callback',
    label: 'An old decision returns',
    severity: positive ? 'minor' : 'major',
    facts: [
      `Decision (${x.year}, ${ago} years ago): ${x.summary}`,
      `At the time the independent review said: ${x.review}`,
      outcomes.length ? `What has happened since: ${outcomes.join('; ')}` : 'No measured effect has landed yet; the argument is about what it did to people',
      x.winners.length ? `Who gained: ${x.winners.join('; ')}` : '',
      x.losers.length ? `Who lost: ${x.losers.join('; ')}` : '',
      `Verdict so far: ${positive ? 'it is looking like a good call' : 'it is looking like a mistake'}`,
      `Open the event with the elapsed time and the decision by name, e.g. "${cap(WORDS[ago])} years after the government decided to ${said}…"`,
    ].filter(Boolean),
    hint: {
      title: `${cap(WORDS[ago])} years on, the decision to ${said.slice(0, 50)} is back in the news`,
      description: `${cap(WORDS[ago])} years after the government chose to ${said.slice(0, 120)}, the results are being counted. ${positive ? 'Supporters say it worked and want credit.' : 'Critics say it has failed and want an apology.'}`,
      choices: [['Defend it', 'Stand by the decision and point to the evidence.'], ['Admit the problems', 'Say what went wrong and what will change.'], ['Move the subject on', 'Refuse to relitigate the past and talk about next year.']],
    },
    shock: {},
    groups,
    scandal: positive ? undefined : 0.8,
    weight: positive ? 1.6 : 2.1,
  };
}

// ------------------------------------------------------------------ choosing the year's events

export interface PickedKind extends EventKindDef {
  beat?: Beat;
}

/** Event kinds for the year: weighted by the country's state, down-weighted when seen recently, plus storyline beats. */
export function pickEvents(g: GameState, base: EventKindDef[]): PickedKind[] {
  const d = directorOf(g);
  const rng = makeRng(g.seed, `events-${g.year}`);
  const p2 = clamp(0.55 * diff(g).events, 0.15, 0.9);
  const n = rng.chance(p2) ? 2 : 1;
  const seen = new Map<string, number>();
  for (const h of [...d.history, ...g.events.map((e) => ({ year: e.year, kind: e.kind }))]) {
    if (h.year >= g.year - 4 && h.year < g.year) seen.set(h.kind, (seen.get(h.kind) ?? 0) + (h.year === g.year - 1 ? 2 : 1));
  }
  const pool = [...base, ...extraEventKinds].map((k) => {
    let w = 0.01;
    try {
      w = Math.max(0.01, k.weight(g));
    } catch {
      /* a broken weight function must not lose the year's events */
    }
    return { k, w: w * Math.pow(0.4, seen.get(k.kind) ?? 0) };
  });
  const out: PickedKind[] = [];
  for (let i = 0; i < n && pool.length; i++) {
    const total = pool.reduce((t, p) => t + p.w, 0);
    let x = rng.next() * total;
    const idx = pool.findIndex((p) => (x -= p.w) <= 0);
    out.push(pool.splice(idx < 0 ? 0 : idx, 1)[0].k);
  }
  const due = d.beats.filter((b) => b.year === g.year && !b.shown).sort((a, b) => b.weight - a.weight);
  for (const b of due) {
    const kind: PickedKind = { kind: b.eventKind, label: b.label, weight: () => 1, shock: b.shock as Partial<Indicators>, severity: b.severity, fallback: b.hint, beat: b };
    if (out.length >= 3) break;
    // a serious beat displaces a random event rather than piling on
    if (out.length >= 2 && b.weight >= 2 && !out[out.length - 1].beat) out[out.length - 1] = kind;
    else out.push(kind);
  }
  return out;
}

/** Remember what was shown and mark the beats used. */
export function recordEvents(s: GameState, events: GameEvent[]) {
  const d = initDirector(s);
  for (const e of events) {
    d.history.push({ year: e.year, kind: e.kind, title: e.title });
    const b = d.beats.find((x) => x.year === e.year && x.eventKind === e.kind && !x.shown);
    if (b) {
      b.shown = true;
      const st = d.storylines.find((x) => x.id === b.storyId);
      if (st) st.lastBeatYear = e.year;
    }
  }
  d.history = d.history.slice(-60);
}

export const activeStories = (s: GameState) => directorOf(s).storylines.filter((x) => x.active && x.stage > 0);
