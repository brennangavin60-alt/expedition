# Mandate

**Think you could run a country?**

Mandate is a political career and run-the-country simulator. You make the calls on tax, spending and cuts, and an AI predicts what happens based on what actually happened when other countries tried the same thing. Random events, elections, polls and a cabinet that pushes back keep it from going to plan.

Built at **Expedition Hackathon** (Portershed, Galway, 5–6 Dec 2026).

▶️ **Play it:** [expedition-theta-sage.vercel.app](https://expedition-theta-sage.vercel.app)

## Features

- **A year in four steps:** briefing → decide → sign into law → results
- **AI policy outcomes** grounded in real-world precedents, with an offline fallback so the game never stalls
- **Elections and politics:** polls, a legislature, party leadership contests, confidence votes and promises you'll be held to
- **Interactive 3D map** with lenses for approval, voting intention, jobs and housing
- **Economy screen** with every indicator, sparklines and a "why?" breakdown
- **Daily challenge** and quick-start modes

## Built with

React 19 · TypeScript · Vite · Zustand · Express · deck.gl · OpenAI API

## Run it locally

```bash
npm install
echo "OPENAI_API_KEY=your-key" > .env   # optional: without it, AI features use offline fallbacks
npm run dev                              # web on :5173, API on :8787
```

See [docs/BRIEF.md](docs/BRIEF.md) for how the code is laid out.
