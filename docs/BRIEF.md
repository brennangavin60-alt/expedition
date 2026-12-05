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

## Design rules (non-negotiable)
- Serious, minimal, "government briefing room crossed with a well-made strategy game". Dark by default, light theme via `[data-theme]`.
- Use CSS variables only (`--bg`, `--bg-2..4`, `--line`, `--line-2`, `--text`, `--text-2`, `--text-3`, `--accent`, `--accent-text`, `--accent-soft`, `--pos`, `--neg`, `--party`).
  One strong accent (amber `--accent`); the player's party colour `--party` is the secondary accent.
- NO gradients, NO glassmorphism/blur, NO glow/box-shadow effects, NO emoji anywhere, NO sparkle/"AI" icons, no AI imagery.
  Visual interest from typography, layout, data visualisation and the flat icon set.
- Numbers use the `.num` class (IBM Plex Mono, tabular). Serif fonts only for newspaper front pages.
- Conversations use a transcript layout (speaker name + role above the text), never chat bubbles.
- Animations: short and functional (≤ 300ms, or number tickers). Nothing flashy.
- Copy: plain, specific, British/Irish spelling. Use the country's local titles from `g.country.titles`.
- Responsive down to ~380px wide; demo target is a laptop.
- Put component CSS in your own `.css` file next to your screen, imported by the component, with a unique class prefix.
