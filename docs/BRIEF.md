# Mandate — contributor brief

Political career + run-the-country simulator. Vite + React 19 + TypeScript + zustand on the client, Express on the server
(`server/`) which is the only place the OpenAI key is used. Dev: `npm run dev` (web :5173, api :8787, Vite proxies `/api`).

## Read first
- `shared/types.ts` — domain types shared by client, engine and server.
- `src/game/state.ts` — `GameState` (the whole save, persisted to localStorage).
- `src/game/store.ts` — `useGame()`, `getGame()`, `update(fn)` (mutates a structured clone and commits), `go(screen)`, `useStore`.
- `src/game/selectors.ts` — helpers (`playerParty`, `tickLabel`, `aiContext`, `charBrief`, `pollContext`, `latestPoll`, `rivals`, `leaderOf`, ...).
- `src/game/api.ts` — `api(path, body)` and `withFallback(fn, fallback)`. Every AI call MUST have an offline fallback so the game never stalls.
- `src/game/common.ts` — `addNews`, `remember` (character memory).
- `src/game/flow.ts` — general elections (`prepareGeneralElection` → election night screen), `runLeadershipContest`, `runConfidenceVote`, `aiGovernmentYear`, `driftOutOfPower`.
- `src/game/world.ts` — `newGame(options)`, `BACKGROUNDS`, `officeTitle`.
- `src/game/gov.ts` — government year loop.
- `server/routes.ts` + `server/schemas.ts` — every AI endpoint, its prompt and its JSON shape.
- `src/App.tsx` — screen registry; `g.screen` selects the screen.
- UI kit: `src/ui/kit.tsx` (Button, Panel, Tag, Tabs, Slider, Modal, Ticker, Delta, Meter, WorkingSteps, toast), `src/ui/charts.tsx`
  (Sparkline, LineChart with projection bands, SeatBar, Hemicycle, Bar), `src/ui/emblems.tsx` (Flag, PartyLogo, PartyChip), `src/ui/Icon.tsx`.
- Styles: `src/styles/base.css` (tokens, `.num`, `.eyebrow`, `.muted`, `.faint`, `.row`, `.col`, `.spread`), `src/styles/ui.css`
  (`.field`, `.input`, `.textarea`, `.select`, `.choice`, `.divider`, panels, tags), `src/styles/layout.css` (`.page`, `.page-head`, `.grid .g-2 .g-3 .g-4 .g-main`).

## Design rules (simplification pass, December 2026)
These replace the "command centre" art direction. The aim is a calm, readable game with no generic "AI-generated" styling. Check every new or changed screen against them.

### Navigation
- Five places in the sidebar, nothing else: **Country** (the map), **This year** (briefing → decide → sign → results; the season in the career phase; the opposition turn in opposition), **Politics** (polls, parliament, party, promises, cabinet, media), **World** (diplomacy on the globe), **History** (timeline, league table, past results). The mapping lives in `src/shell/sections.ts`.
- Every other screen is a sub-tab inside one of the five, or opens in context (Budget from the Decide step, Referendum and Society from This year, conversations from where they start). Add new screens to `sections.ts`, never as new sidebar items.
- No numbering in tabs, menus, steps or buttons ("01 New career" is wrong).
- Badges only for things that need action this turn (events waiting for a response, offered donations, an open referendum, open diplomatic issues). Never for counts of past things.

### One clear action per screen
- Exactly one primary button per screen, and it is the only amber button there. Everything else is secondary or ghost.
- The year is one path: Briefing → Decide → Sign → Results, with one step indicator shown once.
- Events that need a response sit inside the Decide step. The decision text box is the centre of Decide: large, at the top, with the policy chips under it.
- Target: a full year in five clicks or fewer, plus typing.

### Show each number once
- Top bar: year, approval and the three or four indicators that matter most. Nothing else.
- The briefing shows only what changed this year and why, not stat cards repeating the top bar.
- Full indicator detail lives in one place, Country → Economy, with sparklines and the "Why?" breakdown.

### Typography
- One sans-serif (`--font-ui`, Public Sans) for all UI text, in sentence case. No uppercase headings, no letter-spaced labels, no `text-transform: uppercase` outside the exceptions below.
- Monospace (`.num`, `--font-num`) only for numbers.
- The condensed display face (`--font-big`, `.display`) only for big moments: the year on the turn transition, the election result, newspaper headlines (and the front pages' own mastheads).
- Hierarchy: one page title (`h1`, 28px), section headings (`h2`, `h3`), body text at 16px with a 1.55 line height.

### Colour
- Neutral dark base; the light theme must keep working. Amber (`--accent`) is reserved for the single primary action and the player's own highlights (their seat, their row, the active tab underline). Party colours only where they stand for parties.
- Green and red only for good and bad changes.
- The map uses proper data scales with a legend: sequential for levels (unemployment, house prices), diverging for change since last year, party colours for voting intention. Neutral grey land, thin region borders, readable labels.

### The map
- About two-thirds of the screen on Country, with one panel on the right.
- Flat or slightly tilted. Raise regions only when a single metric benefits from height, and keep it subtle.
- One lens dropdown, with four quick options: Approval, Voting intention, Jobs, Housing.
- City labels in sentence case, at a readable size, and fewer of them.

### Decoration
- No fake HUD or control-room text, "LIVE" dots, seed numbers, coordinates, or accent bars above cards.
- No glow, grain or scanlines, except on the turn transition and election night.
- The news ticker appears only when there is new news, and never repeats an item.
- Sound is off by default.

### Layout and spacing
- Fewer borders. Separate sections with space and at most one divider line; never a box inside a box.
- One radius (`--r`, 8px), one border colour (`--line`), spacing from the scale 4/8/16/24/32 (`--s1` to `--s5`).
- Buttons in sentence case with plain labels ("Decide", "Sign into law", "Next year").

### Writing
- Plain, short labels: "Needs a decision" and "Party support", not "On your desk" or "Standing in the party and the house".
- Helper text only where a player would genuinely be confused.
- Plain British/Irish copy with the country's local titles from `g.country.titles`.

### Still applies
- Scenes (`src/features/scenes/`) for tabs where a map does not fit: drawn in code from live game data, with every seat and person interactive. They follow the rules above: sentence-case labels, amber only for the player, glow only on result moments.
- AI imagery only for fictional characters and newspaper photos through `src/features/art/Portrait.tsx`. Never real people, and never a character's name sent to the image model.
- Every AI call has an offline fallback. No emoji. Conversations use a transcript layout. Responsive down to about 380px. `prefers-reduced-motion` and the Fast setting get no camera flights or long transitions. Component CSS in its own prefixed file.
