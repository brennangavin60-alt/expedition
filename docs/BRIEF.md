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

## Art direction (replaces the old design rules, December 2026)
The old rules (no gradients, no glow, animations of 300ms or less, nothing flashy, no AI imagery) are cancelled. Mandate should feel like a living command centre for a country, not a website full of option buttons.
- References: election-night broadcast graphics (touchscreen maps, swingometers, seats filling in live), the Bloomberg Terminal (dense live data that looks alive), and grand strategy games (Civilization VI, Democracy 4).
- Mood: a political command centre at night. Deep near-black navy base, the country lit up in data, amber (`--accent`) as the main accent, party colours everywhere. The light theme via `[data-theme]` must keep working.
- Glow, light bloom on the map, subtle grain, depth, layered panels, blur behind overlays and strong motion are allowed. Use them on purpose, not everywhere.
- The map is the game: the shell (`src/shell/`) keeps a full interactive map of the player's country (`src/features/map/`) at the centre on every phase, with pages docked beside it. Tabs where a map doesn't fit use an illustrated scene (`src/features/scenes/`) instead. Scenes are drawn in code from live game data, never static images; every seat and person is interactive. One shared style: front-on or slightly isometric, night lighting, party colours as the main colour.
- Typography: IBM Plex Mono (`.num`, `--font-num`) for numbers and HUD labels. Big Shoulders Display (`--font-big`) for big moments: turn transitions, election results, headlines. `--font-display` and the serif stay for newspaper front pages.
- Every number that changes animates (tick, flash, slide).
- AI imagery is allowed for fictional characters and newspaper photos only, through `src/features/art/Portrait.tsx`, with one treatment (navy-to-colour duotone, halftone, thin colour border), generated once and cached. Never generate images of real people, and never send a character's name to the image model. Demo mode and failures fall back to a monogram.
- Sound is on by default with a mute toggle in the HUD (`src/features/meta/sfx.ts`).
- `prefers-reduced-motion` gets a calmer version: no camera flights, idle animation or long transitions.
- Still applies: CSS variables for colour, no emoji, conversations use a transcript layout (never chat bubbles), plain British/Irish copy with the country's local titles from `g.country.titles`, responsive down to about 380px (scenes may simplify to a list on narrow screens), component CSS in its own prefixed file.
