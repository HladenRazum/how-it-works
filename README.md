# How It Works

Understand anything, one concept at a time. An AI-powered learning app that breaks any topic into a knowledge tree you can expand node by node.

The product spec (v4) lives in the project files. This repository follows its four-week MVP plan:

| Week | Goal | Status |
| ---- | ---- | ------ |
| 1 | Prompt lab: make tree quality good before building UI | Done (prompt tuning continues) |
| 2 | Canvas and core loop (React Flow, streaming, local storage) | **In review** |
| 3 | Find Online (YouTube, Brave or Tavily) | Not started |
| 4 | Sharing, safety, polish | Not started |

## Setup

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # then add your keys
npm run dev                  # http://localhost:3000
```

With no keys at all the app runs on the offline mock provider (placeholder text, an "Offline mock" badge in the top bar), so you can try the whole loop for free.

Which model the app uses: set `HIW_PROVIDER` (same format as the lab, e.g. `anthropic:claude-sonnet-5-5`) and optionally `HIW_EFFORT`. Without `HIW_PROVIDER`, the app uses Claude if `ANTHROPIC_API_KEY` is set, else OpenAI if `OPENAI_API_KEY` is set, else Gemini if `GEMINI_API_KEY` is set, else the mock. If you signed in with `ant auth login` instead of a key, set `HIW_PROVIDER=anthropic`.

**Gemini on the free tier:** create a key at [Google AI Studio](https://aistudio.google.com/apikey), put it in `.env.local` as `GEMINI_API_KEY`, and either leave the other keys empty or set `HIW_PROVIDER=gemini`. The default Gemini model is `gemini-3.8-flash`. The free tier has low daily request limits (one tree with a few expansions is several requests), and Google may use free-tier prompts to improve its products, so keep private material out of it. `HIW_EFFORT` maps to Gemini's thinking level: `minimal`, `low`, `medium` or `high`.

API keys live only in `.env.local` on your own machine. `.env*` files are ignored by git (except `.env.example`). For Claude you can also run `ant auth login` instead of setting `ANTHROPIC_API_KEY`.

## Code layout

```
src/lib/schema/node.ts       Zod schemas: generated nodes, stored nodes, trees
src/lib/tree.ts              Build trees from model output; context for expansions
src/lib/ai/types.ts          ModelProvider interface (provider-independent layer)
src/lib/ai/providers/        Adapters: anthropic, openai, gemini, mock (offline)
src/lib/ai/prompts.ts        Versioned prompts (PROMPT_VERSION)
src/lib/ai/operations.ts     generateTree, expandNode, explainNode
src/lib/ai/pricing.ts        Per-model prices for cost reports
src/lib/ai/streaming.ts      Streaming generateTree / expand / explain as events (spec 7.10)
src/lib/ai/partial-json.ts   Parses JSON that is still streaming in
src/lib/ai/events.ts         NDJSON event types shared by server and browser
src/app/api/{tree,expand,explain}/route.ts   Streaming API routes
src/components/Workspace.tsx Tree page: state, streaming, saving, top bar
src/components/TreeCanvas.tsx, NodeCard.tsx   React Flow canvas and compact node cards
src/components/SidePanel.tsx Node details, Break it down + mode override, regenerate
src/lib/client/              Dagre layout, localStorage saving, NDJSON reader
lab/benchmark.ts             The 15 benchmark topics and fixed expansion paths
lab/rubric.ts                Scoring rubric and AI-judge prompt
lab/run.ts                   Generate benchmark trees
lab/judge.ts                 Score trees with an AI judge
lab/report.ts                Report: checks, latency, cost, scores, comparisons
```

### The model layer

Every model call goes through `ModelProvider.generateStructured`, which sends a JSON schema to the provider's structured-output mode (Claude `output_config.format`, OpenAI Responses `json_schema`). Each reply is then checked against a stricter Zod schema (child counts, lengths, requested mode). Adding a provider means writing one small adapter. Each stored node records provider, model and prompt version.

Provider specs look like `anthropic`, `anthropic:claude-sonnet-5-5`, `openai:gpt-6.2-sol` or `gemini:gemini-3.8-flash`. Defaults: `claude-opus-5-5`, `gpt-6.2-sol` and `gemini-3.8-flash`. The Gemini adapter uses the official `@google/genai` SDK with `responseJsonSchema` structured output.

## The app (week 2)

`npm run dev`, then open http://localhost:3000.

- **Home**: type a question or pick an example, choose the Explain it level, press Map it. Trees made in this browser are listed under "On this device".
- **Tree page** (`/tree/<id>`): the root and its children stream onto a React Flow canvas laid out with Dagre (left to right, or top to bottom with the arrows button). Click a node to read it in the side panel; click a node's count badge to collapse or expand its branch.
- **Break it down**: the AI picks Parts or Steps; the arrow next to the button lets you force Parts, Steps or Prerequisites. Children stream in one by one and are marked "new" until opened. Stop cancels a running generation; what already arrived stays.
- **Explain it**: switching level rewrites the selected node's text (streamed) without changing the tree. Other nodes are rewritten when you open them. Each level's text is cached on the node.
- **Visuals**: explanations can include a small diagram (the AI describes boxes and arrows, the app draws them) and a picture from the best-matching Wikipedia article. The browser sends the search phrase to Wikipedia when a node is opened. Nodes made before this feature get visuals after "Regenerate explanation".
- **Side panel**: drag its inner edge to resize it, or use the header button to move it to the other side. Both are remembered in this browser.
- **Regenerate**: replace a node's explanation or its children. "Switch back" in the canvas restores the previous version (until the next change or a page reload).
- **Token use**: with `npm run dev`, the canvas shows how many tokens the tree has used and roughly what they cost. Cancelled and failed calls are not counted. A production build neither sends nor shows this.
- **Saving**: every change is written to localStorage as it happens. Below 768px wide the canvas is replaced by the side panel's list of children.

The API routes (`POST /api/tree`, `/api/expand`, `/api/explain`) stream NDJSON events: each child is previewed once its title and summary are complete, then validated with Zod when finished; an invalid child is dropped and logged rather than failing the expansion.

## Prompt lab

```bash
# Offline smoke test: no keys, no cost, checks the pipeline end to end
npm run lab:mock

# Generate benchmark trees with a real model
npm run lab -- --provider anthropic:claude-opus-5-5
npm run lab -- --provider openai:gpt-6.2-sol
npm run lab -- --provider gemini:gemini-3.8-flash --topics dns,jet-engine --levels grown_up   # fits the free tier better than a full run

# Score them with an AI judge (default judge: anthropic:claude-opus-5-5, effort high)
npm run lab:judge -- --run lab/runs/<run-id>

# Report for one run, or compare several
npm run lab:report -- --run lab/runs/<run-id>
npm run lab:report -- --runs lab/runs/<a>,lab/runs/<b> --out lab/compare.md
```

Useful flags for `npm run lab`:

| Flag | Meaning |
| ---- | ------- |
| `--topics dns,inflation` | Only these topic ids (see `lab/benchmark.ts`) |
| `--levels grown_up` | Only these levels: `like_im_5`, `grown_up`, `expert` |
| `--mode mechanism` | Force a decomposition mode instead of `auto` |
| `--effort low` | Provider effort setting (Claude: low to max; OpenAI and Gemini: minimal to high) |
| `--concurrency 4` | Parallel trees |
| `--name my-run` | Folder name under `lab/runs/` |

A full run is 15 topics × 3 levels = 45 trees and 225 model calls: the root at every level, both fixed paths three levels deep at Grown-up, and one path at the other two levels. Try a few topics first (`--topics dns,jet-engine --levels grown_up`) to check your keys and costs.

Each run folder holds `manifest.json`, one JSON file per tree under `trees/<topic>/<level>.json` (the tree plus every call's latency, tokens, cost and any validation errors), judge scores under `judge/`, and `report.md`. Runs are git-ignored; commit a baseline by hand when you pick one.

### How to use it

1. Run the benchmark with two models and judge both with the same judge.
2. Read the trees and the judge's issue list. Spot-check the judge against your own scores.
3. Change prompts in `src/lib/ai/prompts.ts`, bump `PROMPT_VERSION`, rerun, compare.
4. Keep a change only if the average score does not drop.

## Scripts

| Script | What it does |
| ------ | ------------ |
| `npm run dev` | Next.js dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests (Vitest) |
