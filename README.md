# How It Works

Understand anything, one concept at a time. An AI-powered learning app that breaks any topic into a knowledge tree you can expand node by node.

The product spec (v4) lives in the project files. This repository follows its four-week MVP plan:

| Week | Goal | Status |
| ---- | ---- | ------ |
| 1 | Prompt lab: make tree quality good before building UI | **In progress** |
| 2 | Canvas and core loop (React Flow, streaming, local storage) | Not started |
| 3 | Find Online (YouTube, Brave or Tavily) | Not started |
| 4 | Sharing, safety, polish | Not started |

## Setup

Requires Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # then add your keys
npm run dev                  # http://localhost:3000
```

API keys live only in `.env.local` on your own machine. `.env*` files are ignored by git (except `.env.example`). For Claude you can also run `ant auth login` instead of setting `ANTHROPIC_API_KEY`.

## Code layout

```
src/lib/schema/node.ts       Zod schemas: generated nodes, stored nodes, trees
src/lib/tree.ts              Build trees from model output; context for expansions
src/lib/ai/types.ts          ModelProvider interface (provider-independent layer)
src/lib/ai/providers/        Adapters: anthropic, openai, mock (offline)
src/lib/ai/prompts.ts        Versioned prompts (PROMPT_VERSION)
src/lib/ai/operations.ts     generateTree, expandNode, explainNode
src/lib/ai/pricing.ts        Per-model prices for cost reports
lab/benchmark.ts             The 15 benchmark topics and fixed expansion paths
lab/rubric.ts                Scoring rubric and AI-judge prompt
lab/run.ts                   Generate benchmark trees
lab/judge.ts                 Score trees with an AI judge
lab/report.ts                Report: checks, latency, cost, scores, comparisons
```

### The model layer

Every model call goes through `ModelProvider.generateStructured`, which sends a JSON schema to the provider's structured-output mode (Claude `output_config.format`, OpenAI Responses `json_schema`). Each reply is then checked against a stricter Zod schema (child counts, lengths, requested mode). Adding a provider means writing one small adapter. Each stored node records provider, model and prompt version.

Provider specs look like `anthropic`, `anthropic:claude-sonnet-5-5` or `openai:gpt-6.2-sol`. Defaults: `claude-opus-5-5` and `gpt-6.2-sol`.

## Prompt lab

```bash
# Offline smoke test: no keys, no cost, checks the pipeline end to end
npm run lab:mock

# Generate benchmark trees with a real model
npm run lab -- --provider anthropic:claude-opus-5-5
npm run lab -- --provider openai:gpt-6.2-sol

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
| `--effort low` | Provider effort setting (Claude: low to max; OpenAI: minimal to high) |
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
