# Extending Mandate

How new features plug in without touching each other. Read this before adding a system.

## The idea

Mandate lets people find out whether their ideas for running a country would actually work. Every feature should make consequences clearer, more honest or more human. If a feature does not serve that, cut it.

## Layout

- `shared/types.ts`: data types shared by client and server.
- `src/game/state.ts`: `GameState`, the single source of truth, persisted to localStorage (`src/game/store.ts`).
- `src/engine/*`: deterministic, seeded simulation (economy, politics, elections). No AI and no randomness outside `makeRng(seed, salt)`.
- `src/game/*`: game flow (`gov.ts` government year, `flow.ts` elections/coalitions/contests, `career.ts` career phase, `conv.ts` conversations).
- `src/features/<feature>/`: one folder per feature area. `index.ts` registers that feature's systems and UI on import. `src/features/index.ts` imports them all before the app renders.
- `server/routes.ts`: core AI routes. `server/ext/<feature>.ts`: one file per feature area, routes mounted at `/api/ext/...`.
- `server/ai.ts`: `callJson()`: zod-validated JSON calls, cached, with timeouts. Fairness and writing rules (`server/style.ts`) are appended to every system prompt automatically.

## Game state rules

- One source of truth. Never copy indicators, approval or seats into feature state; read them from `GameState`.
- Existing extension fields on `GameState` (`capital`, `cabinet`, `markets`, `partners`, `pressure`, `protests`, `donations`, `referendums`, `achievements`, `counters`, …) belong to the feature that owns them.
- Anything else a feature stores goes in `s.sys[<featureId>]`. Give it a typed accessor in the feature folder, e.g.
  `export const citizens = (s: GameState) => (s.sys.citizens ??= { list: [] }) as CitizensState;`
- Fill defaults in your system's `init(s)`. It runs on new games and on every loaded save, so it must be idempotent. Old saves must keep loading.
- State changes only go through `update((s) => { ... })` from `src/game/store.ts`. It clones, so mutate `s` freely inside.

## Game systems (`src/game/systems.ts`)

```ts
registerSystem({
  id: 'markets',
  init(s) {},                    // defaults
  preStep(s, ctx) {},            // before the macro model: add effects
  postStep(s, ctx) {},           // after indicators and approval are updated
  afterSign(results) {},         // async, after the year is on screen: AI flavour, runs in parallel
  onNewYear(s) {},               // start of each government year
  onElection(s, result) {},      // after a general election is applied
  context(s) { return {} },      // extra facts merged into aiContext() for every AI call
});
```

Inside `preStep` and `postStep`, use the labelled helpers so the "Why?" breakdown can explain every change:

- `addEffect(ctx, 'gdp_growth', -0.3, 'Bond market sell-off', 'system')`: an indicator effect landing this year.
- `addGroupDeltas(ctx, 'Nurses strike', { public_sector: -3 })`: approval swings per voter group.
- `addScandal(ctx, 2, 'Donor scandal')`: a hit to every group's approval.
- `adjustApproval(s, ctx, -1.5, 'Lost a key vote')`: postStep only, moves overall approval.
- `ctx.notes.push('...')`: a line on the results screen.

Political capital: `addCapital(s, delta, reason)`, `spendCapital(s, n, reason)`. Difficulty knobs: `diff(s)`. Counters for achievements: `bump(s, 'key')`.

Systems run in a try/catch. A broken system logs and is skipped, so it never breaks a turn.

## UI (`src/ui/slots.tsx`)

- `registerScreen({ id, component })`, then `go(id)` navigates there. Add `fullscreen: true` for takeover screens.
- `registerNav({ id, label, icon, order, show })`. Core items sit at 10, 20, 30… so pick orders in between.
- `registerSlot('results.main' | 'results.side' | 'briefing.main' | 'briefing.side' | 'decisions.review' | 'decisions.side' | 'opposition.main' | 'popularity.main' | 'menu' | 'settings', { id, order, component, show })`.
- Panels in slots are wrapped in an error boundary, so a crash hides the panel and the screen survives.
- `WhyButton` / `WhyProvider` (`src/ui/why.tsx`) open the cause breakdown for any indicator or approval value with `causes`.

## Design rules (strict)

- Serious, minimal, human-made. Dark by default, light theme supported. Amber accent (`--accent`, text on light uses `--accent-text`) and party colour (`--party`).
- No gradients, glassmorphism, glows, drop shadows beyond `--shadow`, emoji, sparkle icons or AI-generated images. No "AI is thinking" spinners: use skeleton blocks or `WorkingSteps` with concrete steps ("Treasury is costing the package").
- Use CSS variables from `src/styles/base.css` and the components in `src/ui/kit.tsx` (`Panel`, `Button`, `Tag`, `Tabs`, `Slider`, `Modal`, `Ticker`, `Delta`, `Meter`, `Empty`, `KeyValue`, `toast`), `src/ui/charts.tsx` (`LineChart`, `Sparkline`, `SeatBar`, `Hemicycle`, `Bar`) and `src/ui/Icon.tsx`. Numbers use the `num` class (tabular mono).
- Each feature has its own CSS file next to its components, with class names prefixed by the feature (e.g. `.ct-` for citizens).
- Responsive: check at 1280×800 and 390×844. Grids collapse to one column under ~760px.
- Accessibility: real buttons or `role="button"` with keyboard handlers, visible focus, `aria-label` on charts and icon-only buttons, colour never the only signal.

## AI calls

- Client: `api<T>(path, body)` from `src/game/api.ts`, always wrapped in `withFallback(fn, fallback)`. It handles timeouts, one retry and demo mode. The fallback must be a sensible deterministic result, so the game never freezes.
- Independent calls run in parallel (`Promise.all`). Put the numbers on screen first, then fill text in as it arrives.
- Server: add routes in `server/ext/<feature>.ts` via `register(route)`. Use `callJson({ task, tier: 'fast' | 'strong', system, user, schema, shape })`. Prefer `fast`; use `strong` only for judgement-heavy reviews.
- Voices: journalists are sharp and sceptical; the opposition is combative and specific; citizens sound like ordinary people (short sentences, concrete money and time worries, no policy jargon); civil servants are dry and precise; foreign leaders are polite but transactional.
- Send `avoid_repeating` (recent headlines and phrases) where repetition is likely.
- Never send or log the API key. All AI goes through our server.

## Demo mode

`src/features/meta` registers a resolver with `setDemoResolver`. It answers `api()` calls from recorded responses with no network. If a route has no recording, the call throws and the caller's fallback is used. So every feature's fallback must read well on its own.

## Testing

- `npx tsc --noEmit -p .` must pass.
- Headless turn check: `npx tsx scripts/turn-check.ts 3` (government years with every AI call failing).
- Browser: the dev server is at http://localhost:5173. `agent-browser` drives it. Seed a game from the setup flow or the quick-start screen.
