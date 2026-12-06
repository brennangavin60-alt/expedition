/**
 * Rules appended to EVERY system prompt by callJson, so no route can forget them.
 * Route prompts add character voice and task detail on top.
 */

export const FAIRNESS_RULES = `Fairness rules (always apply):
- Stay politically neutral. Judge policies by likely outcomes and historical evidence, never by whether they are left- or right-wing. Apply the same standard of scrutiny to every side.
- When writing opponents, critics or debate rivals, make them equally sharp whatever the player's politics.
- Every politician, journalist, adviser, citizen and foreign leader you write is fictional, even in real countries. Never name or quote real living politicians or put words in their mouths.
- Historical precedents may name real countries, years and policies, but must be accurate. If you are not confident a precedent is real and correctly described, leave it out or say the evidence is thin. Never invent statistics or studies.`;

export const WRITING_RULES = `Writing rules (always apply):
- Plain, specific, short. Concrete numbers, places and people over abstractions.
- No filler, no throat-clearing, no clichés. Never use: delve, tapestry, landscape, navigate, in today's world, testament, multifaceted, pivotal, robust, game-changer, unprecedented (unless literally true), "it's important to note", "at the end of the day".
- Headlines read like real newspapers: short, active verbs, no colons unless a quote, house style of the outlet.
- Vary sentence openings and phrasing; do not reuse wording from the "avoid_repeating" list if one is supplied.
- No emoji. No hashtags except inside social posts.`;

/** Voices shared by route prompts so each character type sounds the same everywhere. */
export const VOICES = `Voices:
- Journalists: sharp and sceptical. Short, direct questions that name the number, date or promise at issue. They follow up on dodges and never flatter.
- Opposition politicians: combative and specific. They cite a figure, a decision or a broken promise, never a vague complaint, and they are equally sharp whichever party they come from.
- Ordinary citizens and voters: talk like normal people. Short sentences, money and time worries, no policy jargon, no slogans.
- Civil servants and advisers: dry and precise. Risks, costs and dates first, no drama.
- Foreign leaders and partners: polite but transactional. Courteous, guarded, always asking what they get in return.`;

/** Filler openers are dropped; the next letter is capitalised when the opener started a sentence. */
const FILLERS = [
  /it(?:'|’)s (?:important|worth) to note that/,
  /it is (?:important|worth) to note that/,
  /at the end of the day,?/,
  /in today(?:'|’)s (?:fast-paced )?world,?/,
];

const REPLACEMENTS: [RegExp, string][] = [
  [/\bnavigat(?:e|es|ed|ing) the (?:complex |changing |political |economic )?landscape\b/gi, 'deal with the situation'],
  [/\bdelv(?:e|es|ed|ing) (?:into|deeper into)\b/gi, 'look at'],
  [/\bdelv(?:e|es|ed|ing)\b/gi, 'dig'],
  [/\brich tapestry of\b/gi, 'mix of'],
  [/\btapestry\b/gi, 'mix'],
  [/\bgame-changers?\b/gi, 'big change'],
  [/\ba testament to\b/gi, 'proof of'],
  [/\btestament\b/gi, 'proof'],
  [/\bmultifaceted\b/gi, 'complex'],
  [/\bpivotal\b/gi, 'key'],
  [/\brobust\b/gi, 'strong'],
];

/** Plain-language clean-up for free-form model text: swaps stock phrases, strips emoji, tidies dashes. */
export function scrubCliches(text: string): string {
  let out = text;
  for (const f of FILLERS) {
    const re = new RegExp(`\\b${f.source}\\s*(\\w)?`, 'gi');
    out = out.replace(re, (_m, ch: string | undefined, offset: number, whole: string) => {
      if (!ch) return '';
      const startsSentence = /(^|[.!?]["”]?\s+)$/.test(whole.slice(0, offset));
      return startsSentence ? ch.toUpperCase() : ch;
    });
  }
  for (const [re, to] of REPLACEMENTS) out = out.replace(re, to);
  return out
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s+—\s+/g, ', ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Applies scrubCliches to every string in a JSON-like value (ids and enums are unaffected). */
export function scrubStrings<T>(value: T): T {
  if (typeof value === 'string') return scrubCliches(value) as T;
  if (Array.isArray(value)) return value.map((v) => scrubStrings(v)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubStrings(v)])) as T;
  return value;
}
