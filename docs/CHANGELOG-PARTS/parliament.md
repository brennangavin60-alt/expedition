## Parliament, cabinet and political capital

Votes now work like votes. The house is counted in seats, your own backbenchers can rebel, and you can spend political capital to get a package through.

**Political capital**
- A 0 to 100 stock, shown in the decisions review, on the briefing and decisions side panels (with its log), and on the Cabinet screen.
- Earned by winning a contested vote (+3, +1 if nobody was in doubt), approval of 45 or more (+1) or 55 or more (+2.5), strong interviews, debates and questions (+2 each, capped), and winning an election (+10). Scaled by the difficulty's capital gain.
- Lost to low approval (−2 a year below 30) and to unspent standing above 75 fading (−2 a year), so it cannot be hoarded.
- Spent on whipping a vote through (15), overruling a coalition partner's red line (8), calling in favours with independents or an abstaining party (6), persuading a rebel with a favour (4 to 6), sacking a minister (5), reshuffling (8), keeping a promise (3) and extra "What if?" previews (8).

**Votes as seat counts**
- The review step shows yes, no and abstain against the majority line, split into government, opposition, and independents and small parties, and by party. A vote passes when yes beats no, so abstentions help a minority government. A tie fails.
- Independents come from the country's independents party if it is in opposition, otherwise from the smallest opposition parties, plus any seats the party table does not account for.
- Without adviser stances (AI offline) opposition parties get a deterministic default: close parties abstain, very close ones back the package, and minority governments get more abstentions.

**Rebels**
- The party's named characters (rivals and colleagues) plus generated backbenchers (14 in total, with faction, ambition and loyalty, created from the names engine) form a whips' list of up to 10 MPs outside the cabinet. Each carries a few votes.
- Each one's risk depends on the package direction against their faction and ideology, ambition, party unity, loyalty, faction anger, grievances and approval. High risk votes no, middling risk abstains.
- Per rebel, once each: offer a deal (a tracked promise: a post, a say in next year's budget, a constituency project, odds from loyalty and ambition), make a concession (softens the package, costs approval with a group this year, labelled in "Why?"), spend capital, or threaten the whip. The whip threat sometimes works, always angers the faction, and when the rebel calls it they sit as an independent and vote no. The count updates live.
- Promises must be kept (3 capital, or appoint them to the cabinet) by the end of the next year, or the MP turns on you and their faction hears about it. Whips can be restored.
- Optional one-line AI reaction in the rebel's voice (`/api/ext/parliament/reaction`); the engine writes a line first.

**Losing a vote**
- Last year's budget rolls over. Approval takes a labelled hit, the party's rivals gain ambition, MP support falls, and a leadership challenge can follow.
- The opposition tables a motion of no confidence only when you do not command a majority, the margin is 3% of the house or more, or the coalition is shaky. A partner that walks out still triggers it through the existing coalition check.
- Forcing a vote leaves resentment: lower party unity, angrier factions, a small hit to coalition stability. Overruling a partner costs 8 stability instead of 22.

**Cabinet**
- Six portfolios (finance, health, housing, education, justice, foreign affairs) with the country's own titles. Filled from the party's named people when you first govern, balancing factions and ability.
- Each year ministers deliver well or badly. The effect is small and labelled in "Why?" (for example "Minister for Health: competent delivery"). Ministers can leak, resign in protest at a package that cuts against their faction, or plot against you when approval is low. A resignation leaves a vacancy that costs you until you fill it.
- The Cabinet screen (nav order 35) shows competence, loyalty, ambition, strengths and weaknesses, and lets you reshuffle (8 capital) or sack (5). A dropped minister remembers it.

**What if?**
- Before signing, ask for a preview: the engine's three-year projection against current policy, plus a Treasury estimate from the fast AI tier (`/api/ext/parliament/whatif`) covering indicators, voter groups and delivery risks, with a confidence level.
- Three free previews per term (reset by each election), then 8 capital each. The panel says how many are left. Asking again about the same package costs nothing.

**Faster turns**
- The vote panel now leads with the verdict and the sign button, and the vote panel sits first on small screens. `signCurrentPackage()` is exported from `src/features/parliament` for a keyboard shortcut.

**Files**: `src/features/parliament/*`, `server/ext/parliament.ts`, the vote and preflight code in `src/game/gov.ts`, `src/screens/gov/DecisionsScreen.tsx`, `ParliamentScreen.tsx` and `house.css`, the `Preflight` type in `src/game/state.ts` and `Minister` in `shared/types.ts`.

**Checks**: `npx tsx --import ./scripts/parliament-css-hook.mjs scripts/parliament-check.ts` (cabinet, counts, persuasion, forcing, capital, what-if limits, defeat, reshuffle, career path); `parliament-tune.ts` prints votes for mild, right and left packages across countries; `parliament-sim.ts` plays several years. The CSS hook is needed because Vite handles stylesheet imports that plain tsx cannot.
