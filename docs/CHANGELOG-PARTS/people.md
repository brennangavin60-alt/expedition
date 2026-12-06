## People (id: people)

The human side of the numbers, policies that fail in practice, and a story that builds over years.

### Citizens (`src/features/people/citizens.ts`, `data.ts`, `text.ts`, `ai.ts`, `CitizenCards.tsx`, `CitizensScreen.tsx`)
- Five recurring fictional citizens are generated at init (idempotent, so old saves gain them): a nurse or other public-sector worker, a student renting in the capital, a farmer, a retired couple and a small business owner. Names come from `engine/names.ts` with distinct given names; places come from a table of real towns and regions for each of the 16 real countries (for example a nurse in Castlebar, Co. Mayo, a US corn and soy farmer in Iowa, an Argentine soy farmer in Córdoba province). Custom countries use their own regions, chosen by how urban each is.
- Each has income, rent or mortgage or upkeep, job status, savings, a hospital wait in weeks, tenure, strain and a mood toward the player. Incomes scale from the country's GDP per head (reduced for tax-haven distortion).
- A deterministic yearly model (seeded per citizen and year) moves them from the indicators and decisions: unemployment drives job loss and re-employment, house prices drive rent, policy rates drive mortgages, health spending below the starting level lengthens waits, public pay deals and strikes move the nurse, energy, tariffs and floods hit the farmer, recession and corporate tax hit the business, pensions follow inflation and welfare spending.
- Labelled life events: lost job, found work, graduated (into a job or into unemployment), bought a home, pay rise, emigrated, returned, closed the business, new business, turned against you, now backs you.
- Government years run in the system's `postStep`. Career and opposition years have no signed budget, so a store subscriber (`watchYears` in `system.ts`) applies a shorter update with template text when the year turns, with no AI call.
- In `afterSign`, one fast AI call (`/api/ext/people/citizens`) writes a 2 to 3 sentence update per person in their own first-person voice, from the model's "drivers" and life events, with only the relevant decisions and events offered by name. It runs in parallel with the front pages. A template fallback (varied by person and year) is stored if the call fails.
- Results screen (`results.main`): a row of five cards that fade in one after another, skeleton lines until the text arrives, then the words appear one by one (respecting reduced motion). On mobile the row scrolls sideways with snap. A Citizens screen (nav order 15) shows each person's numbers against the start and a year-by-year timeline.
- Mood is deliberately **not** fed back into approval: it is computed from the same indicators and group approval the model already uses, so adding an effect would count them twice. Emigrations, closed businesses and people turning on you are added to the timeline.

### Delivery risk (`delivery.ts`, `DeliveryPanels.tsx`)
- Every spending increase and reform (free-text decisions and event responses with a recognisable programme or a cost) is tracked as a programme. Tax changes, cuts and zero-cost gestures are not. Classification is deterministic: keywords for housing, health, IT, infrastructure, climate, education, defence, welfare and reform, plus size.
- Risk combines state capacity (per country, higher for Sweden, the Netherlands and Germany; lower for Greece 2010 at 0.30 and Argentina 2001 at 0.25; custom countries default to 0.55 with small adjustments), how hard that kind of project is, ambition (cost as % of GDP and effect size), overload (more than two launches in a year), precedents (words in the review's precedents), your own record, and difficulty.
- Each programme gets a hidden fate (about 85% of its risk becomes an actual problem) and moves through on track, delayed, over budget, failed and delivered over 1 to 4 years. Delayed pushes unrealised pipeline entries back a year. Over budget adds a labelled recurring cost (`s.gov.recurring`, `dlv-` ids). Failed cuts unrealised effects to a third (the pipeline summary says "failed delivery") and reverses part of benefits already realised through a labelled one-off effect.
- Problems become events the next year (housing target missed, IT system over budget, hospital project delayed, and so on), add a labelled scandal hit, and are listed in `context()` as `delivery_failures` so the opposition's AI reactions use them.
- Panels: "Delivery tracker" on the briefing (status, risk bar, why, history) and "Delivery risk" before signing (estimate from state capacity, size and how many programmes you launch at once).
- Measured over 6 to 8 years of an ambitious package: roughly a third to 45% of programmes hit a problem, about 10% fail outright, with mean risk 34% for Sweden, 42% for Ireland and 52% for Argentina 2001.

### Story director (`director.ts`, `StoriesPanel.tsx`, `server/ext/people.ts`)
- `s.sys.director` holds storylines, queued beats, an event history and used callbacks. `prepareYear` is idempotent per year and is called from `loadEvents`, `onNewYear` and `preStep`.
- Storylines: a rival's long rise (their ambition is nudged while the leader is unpopular; three stages, one at a time, never in the first year), a scandal that grows (follow-up leaks and an inquiry report, more likely if the original was brushed off), an old decision returning two to five years later (picked by salience and referred to by name, with what has happened since and who gained or lost), a coalition partner losing patience (stability trend, three stages), and delivery problems.
- `pickEventKinds` (`gov.ts`) now delegates to `pickEvents`: kinds seen in the last four years are down-weighted (by 0.4 per sighting, doubled for last year), system-contributed `extraEventKinds` join the pool, the chance of a second event scales with `diff(s).events`, and a beat adds an event or, if serious, replaces a random one (at most three events a year).
- `loadEvents` now calls the new `/api/ext/people/events` route with the beats' facts, named past choices, a list of titles to avoid and active stories, and falls back to the old fallback texts (beats carry their own).
- Beat effects apply when the year resolves: labelled scandal hits and group swings in `preStep`, party unity, coalition stability and trust in `postStep`. Engaging with an event softens them. "Developing stories" panel on the briefing side.

### AI routes
- `POST /api/ext/people/citizens` and `POST /api/ext/people/events` (both fast tier, no caching). Prompts have a voice for each writer (ordinary people speaking for themselves; newspaper headlines), the shared fairness and writing rules apply, and the writer is told to use only the supplied facts.

### Files outside the people folder
- `src/game/gov.ts`: the events section only (`pickEventKinds`, `loadEvents`) plus one import line.
- Scripts: `scripts/people-check.ts` (headless years, citizens, delivery rates, old-save and career-year checks; run with `npx tsx --import ./scripts/parliament-css-hook.mjs scripts/people-check.ts [years] [country] [seed] [stress]`), `people-ai-check.ts` (real AI routes), `people-save.ts` (writes a save for browser testing), `people-regions.ts`.

### Decisions and gaps
- Citizen text during career and opposition years is template text only, to keep those phases fast.
- Beats that do not fit in a year (more than three events) are dropped; delivery problems still show in the tracker and in notes.
- Delivery fates and citizen outcomes are seeded, so the same save replays the same way; the AI never sees the hidden fate.
- Not done: letting event choices change a beat's effect beyond "engaged or not"; weighting the citizens' text by AI-chosen relevance beyond keyword matching.
