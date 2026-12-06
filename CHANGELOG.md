# Changelog

## Unreleased: simpler interface (branch `hoplite/akragas-294b2d54`)

A pass to remove clutter and the generic "AI-generated" look. No feature or game logic was removed; every screen is still reachable. The rules are now the design section of `docs/BRIEF.md`.

### Navigation and flow
- The 13-item sidebar is now five places: Country, This year, Politics, World and History (`src/shell/sections.ts`). Everything else is a sub-tab: Economy, Outlook, Society and Citizens under Country; Polls, the legislature, Party, Cabinet, Promises and Media under Politics; Diplomacy under World; Timeline and League table under History. Budget, the referendum, speeches and conversations open in context.
- The year is one path: Briefing → Decide → Sign → Results, with one step indicator. A full year takes 4 clicks plus typing (Decide, Send to cabinet, Sign into law, Next year). An election takes 1 click from the end of the count to the new term ("Govern with …").
- Decide puts the decision box at the top with suggestions under it, then the events that need a response. Pressure-group offers and diplomatic issues moved from the briefing into Decide, so the briefing has no competing actions.
- Badges only count things that need a response this turn.
- New Economy screen (Country → Economy): every indicator once, with its sparkline and the Why? breakdown, plus public finances and pending effects. The briefing no longer repeats indicator cards; it shows what changed and what needs a decision.

### Look
- One sans-serif in sentence case. Uppercase, letter-spaced labels and numbering ("01 APPROVAL") are gone. Monospace is used only for numbers. The condensed display font is kept for the turn card, the election result headline, vote results and newspaper mastheads.
- Amber marks only the one primary button on each screen and the player's own highlights. Toggles, selected chips, step indicators, tabs, the map and scene labels are neutral.
- Fewer boxes: results, indicators, timeline entries, callouts and empty states are separated by spacing and one divider line instead of bordered panels. One radius, one border colour and a 4/8/16/24/32 spacing scale.
- Removed decoration: fake HUD text (coordinates, seed, "LIVE"/"ON AIR"/"SCENE" tags), accent bars above cards, glows, grain and the globe's glow. The news bar only shows stories that are new and not repeated.
- Sound is off by default. Existing saved settings are reset to off once, because a deliberate "on" could not be told apart from the old default.

### Map
- Flat, neutral grey land with thin borders and a legend for every lens: a sequential scale for things like unemployment, party colours for voting intention (the legend lists every party that leads a seat).
- The ten lens buttons are now a dropdown with four quick options: Approval, Voting intention, Jobs and Housing. City labels are in sentence case and fewer.
- On Country the map takes about two-thirds of the screen, with one panel on the right.

### Title screen
- Wordmark, "Think you could run a country?" and three buttons: New career, Daily challenge, Quick-start (Continue first when there is a save). Settings, Past runs, About and the theme are small text links. The map sits beside the menu instead of behind it.

### Also
- `scripts/elections-check.ts` imported the old `compass` module renamed on main; it now imports `compass-model`.
- Verified: typecheck, production build, and the turn, core flow, elections, parliament and sim check scripts pass. Browser checks covered the title screen, all five places, the Jobs and Voting intention map lenses, a full year from Briefing to Next year, and election night through to forming a government. Light and dark themes were checked at 1440px, plus 390px mobile.

## Unreleased: interactive scenes (branch `hoplite/akragas-294b2d54`)

Tabs where a map does not fit now show a code-drawn scene (SVG or canvas, no AI images) built from live game state. Docked pages and game logic are unchanged; scenes sit over the map area and the camera dives into the capital as one fades in. All motion is cut under reduced motion and shortened in the new Fast setting (Settings).

- **Parliament chamber** (`src/features/scenes/chamber/`): Politics and Parliament tabs, the review step and votes. Real layouts per preset (Dáil semicircle with government on the chair's right, Commons and Canadian facing benches, Australian horseshoe, Bundestag and others as hemicycles, US House flipped, Riksdag by constituency), generic hemicycle for custom countries. One figure per seat in party colour; hover for name, party, faction and loyalty, click for the character card. Player's seat ringed, chair in place. Before a vote, wavering and opposed rebels are ringed and clicking one opens the persuasion options. Divisions animate as electronic lights, lobby walks or members rising, with a live tally and a result moment. Leaders' Questions/PMQs focus on the speaker with captions and bench reactions. Seats move to the new composition after an election. Confidence votes are dimmer with a slower count, and the result modal waits for the count.
- **Cabinet table** (`src/features/scenes/cabinet/`): top-down table, player at the head, each minister with department, competence, loyalty and a warning when plotting or failing. Reshuffle by dragging from the backbench tray to a seat, or a minister to the tray to sack (or click then click). Moved ministers react with an AI line (new route `/api/ext/parliament/cabinet-line`, offline fallback lines). Before signing, the cabinet meets first and each minister's advice appears at their seat (`/api/ext/parliament/cabinet-advice`, rule-based fallback), then "Count the votes in the chamber".
- **Party room** (`src/features/scenes/partyroom/`): the parliamentary party in faction clusters sized by members, coloured by mood. Leadership challenges split the room with members walking across as support shifts and a live count. A founded party starts with empty chairs that fill as candidates are recruited and elected.
- **Front-page wall** (`src/features/scenes/frontpages/`): a new Media tab. Each outlet's latest front page side by side in its own masthead style, click to read full size, a year scrubber back through past editions (archived from now on; older years cannot be recovered), relationship score under each paper.
- **Globe** (`src/features/scenes/globe/`): World and Diplomacy. Trade partners with arcs by trade share and relationship, open issues flagged, league-table view, drag to rotate, click a pin for details. Land from Natural Earth, bundled.
- **Local council chamber** (`src/features/scenes/council/`): councillors on the career path see their council with seat numbers from their local election. Taking a position on a local issue goes to a council vote with the same animation. On election to parliament the council chamber hands off to the map and then the national chamber with the new seat lit.
- Narrow screens, and scenes squeezed by a wide docked page, switch to a list layout.
- Dev only: `src/dev/qa.ts` exposes `window.__qa` for setting up scene states in a browser; it is not in production builds.
- Verified so far: typecheck and production build; browser checks of the chamber (confidence vote), cabinet table (drag reshuffle, meeting, hand-off to the division) and council chamber for Ireland at 1440px. Not yet checked in a browser: globe, party room, front pages, council vote and step-up, other countries, light theme, mobile.

## Unreleased: command-centre redesign (branch `hoplite/akragas-294b2d54`)

A new shell, art direction and map. No game logic was changed and every screen is still reachable; screens now dock beside a live map of the country instead of filling the window. `docs/BRIEF.md` has the new art direction in place of the old design rules.

### Shell (`src/shell/`)
- HUD across the top: year, office, and the headline figures, which tick to new values and flash green or red. Sound toggle and menu.
- Nav rail on the left with the player's monogram and party, a docked page on the right (open, wide or hidden; big screens such as decisions, budget and election night widen it), a scrolling news wire at the bottom ("Breaking" when a story lands), and a full-screen turn card on a new year and election night.
- The title screen has a slowly turning ambient map behind a glass menu.
- Modals render into `document.body`. Before this, the dock's blur made every dialog inside it invisible.

### Map (`src/features/map/`, `scripts/build-maps.ts`, `public/maps/`)
- deck.gl, fully offline: Natural Earth 10m admin-1 boundaries merged into each country's game regions for the 16 preset countries (about 576 kB in total). Rebuild with `npx tsx scripts/build-maps.ts`.
- Custom countries get a procedural map from the save seed (noise coastline, regions, cities, rivers), the same every time that save loads.
- Constituencies are seeded Voronoi cells within each region, named after the game's constituencies. They fill with declared winners live on election night.
- Tilted 3D with pan, zoom and fly-to on click. Regions extrude by the selected lens. Ten lenses: approval, voting intention (leading party's colour), unemployment, house prices, emigration, inequality, public services, protests and strikes, delivery projects, and the player's five citizens. Each screen picks a sensible lens until the player chooses one.
- The approval scale centres on the live regional range (regional approval usually spans only a few points), and the legend shows those ends.
- Hover card with the region's or seat's figures; it flips away from the dock.

### Look
- Near-black navy, amber accent, party colours, glow, grain and blur. Big Shoulders Display for big moments; IBM Plex Mono stays for numbers.
- Portraits and sound: see the section below.
- `prefers-reduced-motion`: no camera flights, no idle rotation, a static news wire and plain turn cards.

### Honest gaps
- Only approval, voting intention, protests, projects and citizens are simulated per region. Unemployment, house prices, emigration, inequality and services spread the national figure across regions with a fixed, labelled estimate ("regional estimate" on the legend).
- Some outlying territories are left off the maps: Alaska and Hawaii, French overseas departments, the Canary Islands, Ceuta and Melilla, the Azores, the Caribbean Netherlands and some Australian islands. Canada's territories are folded into neighbouring regions.
- The map loads deck.gl as separate chunks on first use (about 770 kB before gzip); the main bundle stays about 650 kB.
- Verified: typecheck, production build and all ten check scripts; a browser pass at 1440px and 390px over the title, crash briefing, decisions, signing, results with "Why?", election night through the final count, and citizens; a save made by the previous commit (UK 1979) loads in the new shell.

### Portraits and sound
#### AI portraits (fictional people only)
- `server/ext/art.ts`: `POST /api/ext/art/portrait` and `POST /api/ext/art/photo`, `GET /api/ext/art/file/:hash` (mounted ahead of the rate limiter in `server/index.ts`). Uses the OpenAI images API with `gpt-image-2` (the key does not have `gpt-image-1`; override with `MANDATE_IMAGE_MODEL`), 1024x1024, quality low, b64 output. Prompts describe only kind, rough age, gender, role and country style, in black and white on mid-grey, with no text or flags and "must not resemble any real public figure". Character names are never sent. Files are cached at `.cache/art/<sha1>.png` (already git-ignored), so each image is generated once. Max 2 concurrent, 60s timeout, 150 images per server process, 503 `{error}` when there is no key or generation fails.
- `src/features/art/Portrait.tsx` + `portrait.css`: `<Portrait id name kind color size role age gender />`. One treatment everywhere: grey photo multiplied over a navy-to-party-colour gradient (duotone), halftone dot overlay, thin colour border, soft glow. Monogram (Big Shoulders Display 800) on the same background while loading, in demo mode, or if the request fails. Client: localStorage URL cache, global queue of 2, IntersectionObserver lazy start, 40 requests per session.
- Wired into: conversation participant list (and the player), cabinet ministers and candidates, citizen cards and the citizens picker.
- Verified: one real generation succeeded (~8s), second call returned the same URL instantly, file served as `image/png`.

#### Sound
- `src/features/meta/sfx.ts`: WebAudio only. `playSfx('tick' | 'blip' | 'sting' | 'pen' | 'turn' | 'flash' | 'good' | 'bad')` plus the old `click | sign | vote | next`. `sound` now defaults to on for new players (stored settings keep their value). The audio context resumes on first pointer or key press. `tick`, `blip` and `flash` are rate-limited.
- Watcher: signing into law plays `pen`, a new news item `blip`, a pending election result `sting` (replaces the old vote thud), a new year `turn`, and clicks on `.btn` play `tick`.
- `<MuteToggle />` exported from `sfx.ts` (button with `aria-pressed`, label "Sound on" / "Sound off", class `mute-toggle`, unstyled apart from that). `volume` and `mute` icons added to `src/ui/Icon.tsx`.

#### Gaps
- No portrait for the party leader card, career screens or news items yet, and `/art/photo` is not wired into the newspaper.
- Prefers-reduced-motion only removes the portrait fade; sounds are unaffected (mute toggle covers that).
- Generated PNGs are about 1.5 MB each; no downscale step.

## Unreleased: consequences, people and parliament (branch `hoplite/akragas-294b2d54`)

This release extends the original Mandate build without replacing any of its screens. Features are registered as systems (`src/game/systems.ts`) and UI slots (`src/ui/slots.tsx`), and keep their state under `s.sys[featureId]`, so older saves load with defaults filled in. See `docs/EXTENDING.md`.

### Status, honestly
- Verified headlessly: typecheck, production build, and the check scripts for the turn loop, economy, parliament, elections (including the STV count), people, media, world, meta (demo mode and save migration) and core flows (opposition years, confidence vote, leadership contest, custom and historical starts) all pass.
- Browser-checked in the integrated build: title, settings, demo mode, the crash briefing through decisions, the vote preview, signing, results and the approval "Why?" breakdown; every in-government screen at phone width (390px); election night with the STV count and coalition options; the TV debate and the no-confidence vote using live AI. A full career played start to finish in the browser has **not** been done.
- Fixes from that pass: results figures stayed on last year's values (the number animation stopped early in development mode, and on any interrupted animation); several screens were wider than a phone because of a wide table and chart tabs; "Why?" tags overlapped unit labels on indicator cards; the mobile nav did not scroll to the current screen; constituency names like "Galway & West West"; election-night writing quoting vote shares to 14 decimal places; "Leader of Sinn Féin, Sinn Féin" in debates; a duplicated line after a lost confidence vote; "1 item need a response".
- The main bundle is about 660 kB (200 kB gzipped). Demo answers are split out and load on first use; further code-splitting is not done yet.
- AI effect estimates stay bounded and uncertain. The deterministic model decides the numbers and the AI only writes the words.

### Core: explaining consequences
- "Why?" breakdowns on results indicators and approval. Each figure is split into labelled causes (your decisions, delayed effects from earlier years, events, the underlying economy) by re-running the seeded yearly model without each cause.
- Any feature can add labelled effects through helpers in `systems.ts`, so new mechanics show up in "Why?".
- AI calls have timeouts, one retry and a deterministic fallback on every route. Server prompts share fairness and writing rules (`server/style.ts`): politically neutral, fictional people only, real precedents only where accurate.
- Save files carry a version and are migrated on load.
- The dev API server no longer collides with the web server when the host sets `PORT`.

### Media (`src/features/media/`, `server/ext/media.ts`)
- Speeches: budget speech offered when you sign, plus conference, campaign launch, victory and concession speeches. A speech is scored for what the occasion calls for, moves group approval and political capital, and is reported by each outlet in its own slant. Offline scoring is used when AI is unavailable.
- Named outlets: every country now has a broadcaster and an online outlet as well as its papers, each with a relationship to you that changes with what you do. Outlets panel on the popularity screen.
- Press room on the briefing and in opposition.
- Optional voice input using the browser's speech recogniser. Typing stays the default.

### World (`src/features/world/`, `server/ext/world.ts`)
- Diplomacy: trade partners with relationships and named fictional leaders, yearly issues, and negotiations whose outcomes other features can read.
- Society: pressure groups, protests (with a regional map), strikes and donations. Accepted donations can be exposed later as a scandal.
- Referendums: the wording of the question and the regional and group model drive the result; outcome and fallout on a results panel.
- Measured over 8 headless years: about 5 diplomatic issues and 5 donations offered, 2 exposed.

### Meta (`src/features/meta/`, `server/ext/meta.ts`)
- Title screen, About and Settings (default difficulty, demo mode, sound, voice input, tutorial, keyboard shortcuts).
- **Demo mode** plays the whole game with no network or API key: scripted Ireland 2008 events, reviews with precedents, front pages, social posts, interviews, debates, Leaders' Questions, election night and the legacy card are all written offline and validated against the server's schemas. Deficit wording says "surplus" when the books are in surplus.
- Quick starts: Ireland 2008 crash briefing, election night, a no-confidence vote, and a live TV debate.
- Daily challenge (same seed for everyone each UTC day), 16 achievements, past runs, a memoir at the end of a career, a first-run tutorial, keyboard shortcuts, save export and import with validation (bad JSON, newer versions and missing data are refused with a message).

### Economy (id: economy)

Consequences made visible, and a harder, more honest economy.

#### New screens (nav: Budget 25, Outlook 26, League table 85)
- **Budget** (`src/features/economy/BudgetScreen.tsx`, `budget.ts`): where the money comes from (income tax, corporate tax, VAT, other revenue) and where it goes (every department, other fixed spending, debt interest, new recurring commitments, itemised), in % of GDP and in currency. Lines that moved by 0.05% of GDP or more on last year are highlighted. A revenue bar against a spending bar on one scale shades the unfunded gap. In the decisions step a "Your draft" tab compares the draft with what is in force. "Why?" on the booked deficit opens the usual breakdown. Works in government and opposition. Uses `fiscalPicture`/`revenueFor`; the per-tax split adds each tax's `revenueFor` change to an estimated baseline share, so the parts sum to the engine's total. Each year's budget is recorded in `s.sys.economy.budgets`.
- **Outlook** (`OutlookScreen.tsx`, `outlook.ts`, `ageing.ts`, `params.ts`): 10 and 20 year projections of debt, deficit, growth, pension and health costs from an ageing population (old-age dependency by country), housing shortfall (demand from people and smaller households against supply driven by housing spending and prices) and emissions against a 2030/2050-style pathway driven by climate spending. 40 deterministic simulated futures (seeded from the game seed) give 10th to 90th percentile bands that widen with time; each future draws its own trend growth, interest rates, ageing cost, supply and climate response. "What looks fine now and fails later" flags problems (for example "Pension and health costs rise 1.9% of GDP by 2045; the current tax take does not cover it") and names the settings that drive them by rerunning the projection with each setting reverted to its starting value. Charts have aria-labels. Optional Treasury note from `POST /api/ext/economy/outlook-note` with a deterministic fallback. Can run on the draft budget.
- **League table** (`WorldScreen.tsx`, `compare.ts`): the player's country against real countries on growth, unemployment, inflation, debt, deficit and inequality, with an overall average rank and dot strips. For historical starts: other historical starts or today's countries, plus **your version against what actually happened**, year by year (real series from `HISTORICAL`, no new data added) with the real government's timeline. For real-country starts: real start-year figures and budget against yours. A short summary panel sits on the Popularity page.

#### Markets (system `markets`, `markets.ts`)
- Independent central bank (the ECB for euro members, otherwise the national bank) with a smoothed Taylor rule. The ECB follows the euro area and barely moves for one small member; euro historical starts follow the real euro-area rate path. The player can only react.
- Credit rating AAA to D from debt, deficit, growth, inflation and unemployment, pinned to a plausible starting rating per country; at most two notches down and one up a year. Bond yield from the policy rate, rating, stress and panic.
- Borrowing costs feed the deficit through `addEffect`, labelled (central bank rate, rating, panic). Panic years add a labelled growth hit and cost. Below investment grade, credit tightens and growth falls. Shut out of the markets, an EU-IMF (or IMF) programme gives cheaper loans on conditions (approval cost). A country that sinks to CC or worse restructures its debt (35% loss, growth hit, rating restarts at CCC).
- EU rules for EU members: 3% deficit and 60% debt checks with a recession escape clause; briefing warnings; excessive deficit procedure after two years in breach, with approval, growth and (after four years) fine penalties.
- Market sensitivity scales with `diff(s).market`. History kept in `s.markets.history`. Event kind `sovereign_downgrade` is registered in `extraEventKinds`; the event picker in `gov.ts` does not read `extraEventKinds` yet.
- Panels: `briefing.side` (markets), `results.side` (rating change), `popularity.main` (league summary). "Full breakdown" button added to the briefing's "The books" panel.

#### Balance (see `scripts/economy-balance.ts`)
- Ageing costs now bite in the game itself (system `ageing`, labelled "Ageing population: pension and health costs"), so the outlook and the turn agree.
- Historical starts replay the real world's shocks (system `history.ts`): the gap between the real series and the model under the starting budget, less the real government's own fiscal tightening, is applied as a labelled event each year, so 2008 Ireland, Greece 2010, 1979 Britain and Argentina 2001 start as hard as they were.
- Deep cuts to a department (past a 12% tolerance) now cost approval with the groups that use it, and cut infrastructure costs growth (system `services`).
- `stepYear`: overheating (labour market tighter than natural) adds to inflation; the Phillips slope is 0.3. The interest premium on debt is gentler and capped at 5 points (the average rate on a stock of debt moves slowly).
- `politics.ts`: voters also judge levels (growth above 2%, unemployment against the start), and time-in-office fatigue is capped at 2.4 a year instead of 3.
- Results with ten offline years, three seeds (AI effects excluded): max spending ends in a debt spiral, panic and downgrades; cutting every tax wrecks the deficit except in Ireland's surplus position; harsh austerity ends in recession and approval in the teens; populist giveaways follow max spending; a deficit-steering "balanced" strategy scores best in the UK, the US and Italy.

#### Checks
- `npx tsx scripts/economy-check.ts`: causes still sum with all market effects, outlook deterministic with widening bands, views work outside government, old saves get market defaults.
- `npx tsx scripts/economy-balance.ts [years] [countryId ...]`, `scripts/economy-outlook.ts`, `scripts/economy-trace.ts`, `scripts/economy-save.ts` (writes a browser-loadable save).

#### Files
`src/features/economy/*`, `server/ext/economy.ts`, `src/engine/economy.ts`, `src/engine/politics.ts`, `shared/types.ts` (MarketState), `scripts/economy-*.ts`, one button in `src/screens/gov/BriefingScreen.tsx`.

### Parliament, cabinet and political capital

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

### Elections: manifestos, promises, record, campaign, PR-STV count, candidates

#### What was built

- **Campaign hub** (`src/features/elections/CampaignScreen.tsx`, screen id `campaign`). `prepareGeneralElection()` in `src/game/flow.ts` now opens the hub for any player on a ballot; everyone else goes straight to election night. Every step is optional: the "Go to election night" button is always there, and `startElectionNight()` runs the count with whatever has been chosen (default campaign = days spread by population, no new manifesto, default slate). Party members and candidates see only the campaign trail; leaders and heads also get the manifesto tab; founders also get the candidates tab.
- **Manifesto builder** (`ManifestoTab.tsx`, `pledges.ts`, `costing.ts`, `manifesto.ts`). 28 ready-made pledges priced against the budget model (tax moves, spending moves, outcome targets) plus a free-text pledge with area and size. 4 to 8 pledges. A costed table with flags (Unfunded, Double counting, Implausible yield, Vague, Contradiction), a borrowing gauge and a verdict. The AI "independent fiscal council" (`POST /api/ext/elections/cost-manifesto`, strong tier) reviews it; its numbers are only kept where they sit within 0.4x to 2.5x of the budget model, otherwise the model's figure stands. Offline, the budget model alone costs the package. Publishing writes `g.gov.pledges` (structured: `target`, `cost_pct`, `cost_bn`, `flags`, `madeYear`) and `GameState.manifestoYear`, and files the previous manifesto's record in `s.sys.elections.archive`. Drafts survive a refresh.
- **Promise tracker** (`pledges.ts` checkPledge, `system.ts`, `PromisesScreen.tsx`). Every pledge is checked every player year in `postStep` against the budget, indicators and decisions: kept, broken, in progress or not started, with a progress bar and a note ("Moved from 23% to 24%"). Older text-only pledges (from the world enrichment) are given a target by keyword reading on load. Kept and broken promises move approval and trust with labelled "Why?" lines. Promises already marked broken by the AI signal in `gov.ts` are skipped, so nothing is counted twice. `context()` adds `broken_promises`, `kept_promises` and `flip_flop_attacks` to every AI call; the election-night commentary request carries them too. Screen `promises` (nav item order 45) and two panels on the Popularity page.
- **Record vs rhetoric** (`compass.ts`, `Compass.tsx`). A compass (economic x social) with party markers, the player's stated beliefs and the average of their decisions (recent years count more). Decision positions come from `DecisionReview.position`; when absent, one cheap AI call per year in `afterSign` (`POST /api/ext/elections/positions`) fills them, with a keyword and budget-direction classifier as the offline fallback. A gap of 55 points or more after five decisions costs trust and a little approval once a year, and feeds "flip-flopper" lines to the opposition. The SVG has an aria-label and a text alternative below it.
- **Constituency map and campaign** (`TrailTab.tsx`, `campaign.ts`, `src/engine/elections.ts`). 24 campaign days and a pool of money spread across regions with diminishing returns (`regionShift`). A schematic tile map per region (one tile per constituency, grouped to at most 40), coloured by the leading party, with the player's seat outlined; on mobile the tiles are hidden and the region cards and constituency list carry the same information. Local polling per constituency is `localPolling()`, the same model the count uses minus election-night noise. A projected seat bar updates as effort moves. `runGeneralElection` takes optional `regionBoost` and `slate`; existing calls still work.
- **PR-STV count** (`src/engine/stv.ts`, `StvCount.tsx`, `stv.css`, section in `ElectionNightScreen.tsx`). Ireland (`ireland*` country ids) uses STV; every other PR country keeps D'Hondt and FPTP is unchanged. Multi-seat constituencies get candidate fields, Droop quota, first preferences, surplus distribution, bulk eliminations and last seats filled without a quota, with transfers by party affinity then ideological distance and leakage for fringe voters. Seats and vote shares are taken from the count, so national totals match. The election-night screen shows the player's own constituency and the four longest counts as soon as they are declared: bars per candidate, quota line, elected and eliminated states, flows between rows, "Count 3 of 8" stepper, play/pause/next/previous/skip, 2x, and reduced-motion support (no autoplay, no animation). Only the player's constituency count is kept in the save after the election.
- **Candidates for a founded party** (`CandidatesTab.tsx`, `campaign.ts`). One generated profile per recruit in `career.candidates` (name, age, background, strengths, weakness, home region, optional AI blurb from `POST /api/ext/elections/candidate-blurbs` with a deterministic fallback). The player places each recruit and sets how many candidates run per constituency. A new party only appears where it has candidates or reach, with its vote concentrated there; extra candidates split the vote (visible in the STV count, a fixed dilution in FPTP and list systems).

#### Decisions

- Money for the campaign is `career.funds` for founded parties and a fixed pool for everyone else; recruiting from the hub costs the same as the career screen's recruit action and adds to `career.candidates`, so there is one source of truth.
- The compass stretches the average decision by 1.6 so it is comparable with a stated belief; the gap penalty is deliberately mild and capped.
- Outcome pledges (deficit, unemployment) are "kept" the moment the target is reached; "hold" pledges are kept at the end of the term.
- Free-text pledges with no number are tagged "Vague" by the council.

#### Files outside the elections area that were edited

- `shared/types.ts`: `Pledge` fields and new `PledgeTarget`.
- `src/game/flow.ts`: `prepareGeneralElection`, new `startElectionNight`, imports.
- `src/game/gov.ts` (2 lines) and `src/game/selectors.ts` (1 line): in-progress pledges are included alongside open ones when the AI looks for broken promises.
- `src/screens/election/ElectionNightScreen.tsx` and `election.css`: STV count section and campaign facts sent with the commentary request.

#### Not done or known gaps

- The tile map is schematic (a cartogram by constituency count), not geographic. Party colours that are close (the Irish greens) are hard to tell apart on tiles.
- STV surplus transfers use one preference profile per candidate rather than tracking parcels, and Seanad-style quotas are not modelled.
- Free-text reform pledges are matched to decisions by words, so a promise worded very differently from the decision can be missed.
- Voice input and speeches are not part of this area.

### People (id: people)

The human side of the numbers, policies that fail in practice, and a story that builds over years.

#### Citizens (`src/features/people/citizens.ts`, `data.ts`, `text.ts`, `ai.ts`, `CitizenCards.tsx`, `CitizensScreen.tsx`)
- Five recurring fictional citizens are generated at init (idempotent, so old saves gain them): a nurse or other public-sector worker, a student renting in the capital, a farmer, a retired couple and a small business owner. Names come from `engine/names.ts` with distinct given names; places come from a table of real towns and regions for each of the 16 real countries (for example a nurse in Castlebar, Co. Mayo, a US corn and soy farmer in Iowa, an Argentine soy farmer in Córdoba province). Custom countries use their own regions, chosen by how urban each is.
- Each has income, rent or mortgage or upkeep, job status, savings, a hospital wait in weeks, tenure, strain and a mood toward the player. Incomes scale from the country's GDP per head (reduced for tax-haven distortion).
- A deterministic yearly model (seeded per citizen and year) moves them from the indicators and decisions: unemployment drives job loss and re-employment, house prices drive rent, policy rates drive mortgages, health spending below the starting level lengthens waits, public pay deals and strikes move the nurse, energy, tariffs and floods hit the farmer, recession and corporate tax hit the business, pensions follow inflation and welfare spending.
- Labelled life events: lost job, found work, graduated (into a job or into unemployment), bought a home, pay rise, emigrated, returned, closed the business, new business, turned against you, now backs you.
- Government years run in the system's `postStep`. Career and opposition years have no signed budget, so a store subscriber (`watchYears` in `system.ts`) applies a shorter update with template text when the year turns, with no AI call.
- In `afterSign`, one fast AI call (`/api/ext/people/citizens`) writes a 2 to 3 sentence update per person in their own first-person voice, from the model's "drivers" and life events, with only the relevant decisions and events offered by name. It runs in parallel with the front pages. A template fallback (varied by person and year) is stored if the call fails.
- Results screen (`results.main`): a row of five cards that fade in one after another, skeleton lines until the text arrives, then the words appear one by one (respecting reduced motion). On mobile the row scrolls sideways with snap. A Citizens screen (nav order 15) shows each person's numbers against the start and a year-by-year timeline.
- Mood is deliberately **not** fed back into approval: it is computed from the same indicators and group approval the model already uses, so adding an effect would count them twice. Emigrations, closed businesses and people turning on you are added to the timeline.

#### Delivery risk (`delivery.ts`, `DeliveryPanels.tsx`)
- Every spending increase and reform (free-text decisions and event responses with a recognisable programme or a cost) is tracked as a programme. Tax changes, cuts and zero-cost gestures are not. Classification is deterministic: keywords for housing, health, IT, infrastructure, climate, education, defence, welfare and reform, plus size.
- Risk combines state capacity (per country, higher for Sweden, the Netherlands and Germany; lower for Greece 2010 at 0.30 and Argentina 2001 at 0.25; custom countries default to 0.55 with small adjustments), how hard that kind of project is, ambition (cost as % of GDP and effect size), overload (more than two launches in a year), precedents (words in the review's precedents), your own record, and difficulty.
- Each programme gets a hidden fate (about 85% of its risk becomes an actual problem) and moves through on track, delayed, over budget, failed and delivered over 1 to 4 years. Delayed pushes unrealised pipeline entries back a year. Over budget adds a labelled recurring cost (`s.gov.recurring`, `dlv-` ids). Failed cuts unrealised effects to a third (the pipeline summary says "failed delivery") and reverses part of benefits already realised through a labelled one-off effect.
- Problems become events the next year (housing target missed, IT system over budget, hospital project delayed, and so on), add a labelled scandal hit, and are listed in `context()` as `delivery_failures` so the opposition's AI reactions use them.
- Panels: "Delivery tracker" on the briefing (status, risk bar, why, history) and "Delivery risk" before signing (estimate from state capacity, size and how many programmes you launch at once).
- Measured over 6 to 8 years of an ambitious package: roughly a third to 45% of programmes hit a problem, about 10% fail outright, with mean risk 34% for Sweden, 42% for Ireland and 52% for Argentina 2001.

#### Story director (`director.ts`, `StoriesPanel.tsx`, `server/ext/people.ts`)
- `s.sys.director` holds storylines, queued beats, an event history and used callbacks. `prepareYear` is idempotent per year and is called from `loadEvents`, `onNewYear` and `preStep`.
- Storylines: a rival's long rise (their ambition is nudged while the leader is unpopular; three stages, one at a time, never in the first year), a scandal that grows (follow-up leaks and an inquiry report, more likely if the original was brushed off), an old decision returning two to five years later (picked by salience and referred to by name, with what has happened since and who gained or lost), a coalition partner losing patience (stability trend, three stages), and delivery problems.
- `pickEventKinds` (`gov.ts`) now delegates to `pickEvents`: kinds seen in the last four years are down-weighted (by 0.4 per sighting, doubled for last year), system-contributed `extraEventKinds` join the pool, the chance of a second event scales with `diff(s).events`, and a beat adds an event or, if serious, replaces a random one (at most three events a year).
- `loadEvents` now calls the new `/api/ext/people/events` route with the beats' facts, named past choices, a list of titles to avoid and active stories, and falls back to the old fallback texts (beats carry their own).
- Beat effects apply when the year resolves: labelled scandal hits and group swings in `preStep`, party unity, coalition stability and trust in `postStep`. Engaging with an event softens them. "Developing stories" panel on the briefing side.

#### AI routes
- `POST /api/ext/people/citizens` and `POST /api/ext/people/events` (both fast tier, no caching). Prompts have a voice for each writer (ordinary people speaking for themselves; newspaper headlines), the shared fairness and writing rules apply, and the writer is told to use only the supplied facts.

#### Files outside the people folder
- `src/game/gov.ts`: the events section only (`pickEventKinds`, `loadEvents`) plus one import line.
- Scripts: `scripts/people-check.ts` (headless years, citizens, delivery rates, old-save and career-year checks; run with `npx tsx --import ./scripts/parliament-css-hook.mjs scripts/people-check.ts [years] [country] [seed] [stress]`), `people-ai-check.ts` (real AI routes), `people-save.ts` (writes a save for browser testing), `people-regions.ts`.

#### Decisions and gaps
- Citizen text during career and opposition years is template text only, to keep those phases fast.
- Beats that do not fit in a year (more than three events) are dropped; delivery problems still show in the tracker and in notes.
- Delivery fates and citizen outcomes are seeded, so the same save replays the same way; the AI never sees the hidden fate.
- Not done: letting event choices change a beat's effect beyond "engaged or not"; weighting the citizens' text by AI-chosen relevance beyond keyword matching.

## Initial build

The original Mandate game: government turn loop, opposition, popularity, elections, career, interviews, debates and Leaders' Questions, founding a party, custom countries, focus groups, historical starts (Ireland 2008, UK 1979, Greece 2010, USA 2008, Argentina 2001), legacy card, coalitions and leadership challenges.
