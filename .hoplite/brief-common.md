You are one of eight engineers extending "Mandate", a political-career and government simulator (Vite + React + TypeScript client, Express backend that calls OpenAI). The repository is at /tmp/hoplite/workspace. The game already works end to end: setup, career, government years, opposition, popularity, parliament, elections, conversations and legacy. Do NOT restart, rewrite working features or change the design system. Extend what is there.

The core idea: people think they know how to run a country, and this lets them find out whether their ideas would actually work. Everything you build serves that.

READ FIRST: docs/EXTENDING.md (architecture, state rules, system hooks, UI slots, design rules, AI rules, testing). Also skim src/game/systems.ts, src/ui/slots.tsx, src/game/state.ts, shared/types.ts, src/game/gov.ts and src/game/api.ts. The "Why?" cause breakdown and the system/slot plumbing already exist. Use them.

Working with seven other engineers in the same checkout at the same time:
- Only create or edit files you own (listed in your brief). If you must touch a file someone else owns, keep the edit tiny and local, Read the file immediately before every Edit (others may have changed it), and mention it in your report.
- shared/types.ts and src/game/state.ts: only edit the specific interfaces named in your brief. Put new feature types in your feature folder and new state in s.sys[<id>] via an accessor.
- `npx tsc --noEmit -p .` may show errors from other engineers' half-finished work. Fix every error in YOUR files. Ignore the rest, but make sure none come from you.
- Do NOT git commit, push, reset, stash or checkout. The lead commits.
- Do not start or kill servers. The dev server (Vite on http://localhost:5173, API on :8787 behind the /api proxy, tsx watch reloads the server on change) is already running with a real OpenAI key. If the API stops responding after one of your server edits, you probably broke server compilation: check with `npx tsx server/index.ts` on another port via `API_PORT=8799 npx tsx --env-file-if-exists=.env server/index.ts` (kill it afterwards with timeout), then fix.
- Browser testing: use `agent-browser --session <your-id> ...` (always your own session so localStorage is isolated). Run `agent-browser skills get core` once to learn it. Check at `agent-browser --session <id> set viewport 1280 800` and `set viewport 390 844`. Screenshots go under .hoplite/artifacts/<your-id>/.
- Do not use inline interpreter heredocs (python - <<EOF, node -e with generated code). Workspace policy blocks them. Use the file tools to write scripts, then run them with `npx tsx scripts/<file>.ts`.
- Never print, log or commit the contents of .env.

Quality bar:
- Strict design rules from docs/EXTENDING.md: no gradients, glass, glows, emoji, sparkle icons or AI images. Use kit components and CSS variables. Use skeleton loaders, never "AI is thinking" spinners. Responsive and accessible.
- Every AI call goes through api() + withFallback with a sensible deterministic fallback, so the game never freezes. Run independent calls in parallel.
- AI prompts: politically neutral, fictional people only, real and accurate precedents (or say evidence is thin), plain specific writing. server/style.ts rules are appended automatically. Give each character type its voice as described in EXTENDING.md.
- Keep the deterministic simulation honest: bounded effects, uncertainty ranges, labelled causes (use addEffect/addGroupDeltas/addScandal/adjustApproval so the "Why?" breakdown explains your effects).
- Old saves must still load: defaults go in your system's init().
- Test as you go: a headless script under scripts/ for your logic (pattern: scripts/turn-check.ts, which makes fetch fail so fallbacks run), plus real browser checks of every screen you add, at laptop and mobile sizes. Fix what you find.
- Add a section to the end of docs/CHANGELOG-PARTS/<your-id>.md (create it) listing what you built, decisions you made and anything left unfinished. The lead merges these into CHANGELOG.md.

Final report (your last message): files created/changed, what works and how you verified it (commands and browser checks actually run), known gaps, any edits to files you do not own, and new AI routes. Be factual. Do not claim checks you did not run.

=== YOUR BRIEF ===
