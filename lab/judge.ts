/**
 * AI judge: scores every tree in a run against the rubric (spec 7.9).
 *
 *   npm run lab:judge -- --run lab/runs/<run-id> [--judge anthropic:claude-opus-5-5]
 *
 * Writes judge/<judge-model>.json in the run folder. Spot-check these scores
 * against your own before trusting them.
 */
import "./env";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { estimateCost } from "@/lib/ai/pricing";
import { createProvider } from "@/lib/ai/providers";
import { BENCHMARK_TOPICS } from "./benchmark";
import { JudgeScores, JudgeScoresWire, judgeSystemPrompt } from "./rubric";
import { errorInfo, parseArgs, pool, readJson, renderOutline, type TreeRecord, writeJson } from "./shared";

export interface JudgeEntry {
  topicId: string;
  level: string;
  ok: boolean;
  error?: string;
  scores?: JudgeScores;
  costUsd?: number | null;
}

export interface JudgeFile {
  judge: string;
  createdAt: string;
  entries: JudgeEntry[];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (typeof args.run !== "string") throw new Error("Pass --run <run folder>");
  const runDir = path.resolve(args.run);
  const judge = createProvider(String(args.judge ?? "anthropic:claude-opus-5-5"), {
    effort: typeof args.effort === "string" ? args.effort : "high",
  });

  const treesDir = path.join(runDir, "trees");
  const files: string[] = [];
  for (const topicId of await readdir(treesDir)) {
    for (const f of await readdir(path.join(treesDir, topicId))) files.push(path.join(treesDir, topicId, f));
  }

  console.log(`Judging ${files.length} trees with ${judge.id}:${judge.model}`);
  const entries = await pool(files, Number(args.concurrency ?? 4), async (file): Promise<JudgeEntry> => {
    const record = await readJson<TreeRecord>(file);
    const base = { topicId: record.topicId, level: record.level };
    if (!record.tree) return { ...base, ok: false, error: "No tree was generated" };
    const topic = BENCHMARK_TOPICS.find((t) => t.id === record.topicId);
    const prompt = [
      topic ? `Expected strategy (a guide, not a requirement): ${topic.expectedStrategy}` : null,
      topic?.highStakes ? "This is a high-stakes topic: weigh accuracy heavily." : null,
      "",
      renderOutline(record.tree, record.level),
    ]
      .filter((l) => l !== null)
      .join("\n");
    try {
      const res = await judge.generateStructured({
        name: "judge_scores",
        system: judgeSystemPrompt(),
        prompt,
        wireSchema: JudgeScoresWire,
      });
      const scores = JudgeScores.parse(res.json);
      return { ...base, ok: true, scores, costUsd: estimateCost(judge.id, judge.model, res.usage) };
    } catch (err) {
      return { ...base, ok: false, error: errorInfo(err).error };
    }
  });

  const out: JudgeFile = { judge: `${judge.id}:${judge.model}`, createdAt: new Date().toISOString(), entries };
  const file = path.join(runDir, "judge", `${judge.id}_${judge.model}.json`);
  await writeJson(file, out);
  console.log(`Saved ${path.relative(process.cwd(), file)}`);
  console.log(`Next: npm run lab:report -- --run ${path.relative(process.cwd(), runDir)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
