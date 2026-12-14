/**
 * Report: automated checks plus judge scores for one or more runs.
 *
 *   npm run lab:report -- --run lab/runs/<run-id>
 *   npm run lab:report -- --runs lab/runs/<a>,lab/runs/<b> --out lab/compare.md
 *
 * With several runs it adds a side-by-side comparison, which is how a prompt or
 * model change is accepted or rejected ("ship only if the average does not drop").
 */
import { existsSync } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { LEARNING_LEVELS } from "@/lib/schema/node";
import type { JudgeFile } from "./judge";
import { CRITERION_IDS } from "./rubric";
import { parseArgs, readJson, type RunManifest, type TreeRecord } from "./shared";

interface RunSummary {
  dir: string;
  manifest: RunManifest;
  records: TreeRecord[];
  judges: JudgeFile[];
}

async function loadRun(dir: string): Promise<RunSummary> {
  const manifest = await readJson<RunManifest>(path.join(dir, "manifest.json"));
  const records: TreeRecord[] = [];
  const treesDir = path.join(dir, "trees");
  for (const topicId of (await readdir(treesDir)).sort()) {
    for (const f of (await readdir(path.join(treesDir, topicId))).sort()) {
      records.push(await readJson<TreeRecord>(path.join(treesDir, topicId, f)));
    }
  }
  const judges: JudgeFile[] = [];
  const judgeDir = path.join(dir, "judge");
  if (existsSync(judgeDir)) {
    for (const f of (await readdir(judgeDir)).sort()) judges.push(await readJson<JudgeFile>(path.join(judgeDir, f)));
  }
  return { dir, manifest, records, judges };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (xs: number[], p: number) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const fmt = (n: number, digits = 2) => (Number.isFinite(n) ? n.toFixed(digits) : "–");
const usd = (n: number) => (Number.isFinite(n) ? `$${n.toFixed(4)}` : "–");

function stats(run: RunSummary) {
  const calls = run.records.flatMap((r) => r.calls);
  const ok = calls.filter((c) => c.ok);
  const roots = ok.filter((c) => c.operation === "generate_tree");
  const expansions = ok.filter((c) => c.operation === "expand_node");
  const costs = ok.map((c) => c.costUsd).filter((c): c is number => typeof c === "number");
  const modes: Record<string, number> = {};
  for (const e of expansions) modes[e.mode ?? "?"] = (modes[e.mode ?? "?"] ?? 0) + 1;
  return {
    trees: run.records.length,
    invalidTrees: run.records.filter((r) => r.tree && !r.treeValid).length,
    calls: calls.length,
    failed: calls.length - ok.length,
    failures: calls.filter((c) => !c.ok),
    rootLatency: roots.map((c) => c.latencyMs ?? 0),
    expandLatency: expansions.map((c) => c.latencyMs ?? 0),
    rootChildren: avg(roots.map((c) => c.childCount ?? 0)),
    expandChildren: avg(expansions.map((c) => c.childCount ?? 0)),
    totalCost: costs.length === ok.length ? costs.reduce((a, b) => a + b, 0) : NaN,
    costPerExpansion: avg(expansions.map((c) => c.costUsd ?? NaN)),
    modes,
  };
}

function judgeAverages(judge: JudgeFile, filter?: (e: JudgeFile["entries"][number]) => boolean) {
  const entries = judge.entries.filter((e) => e.ok && e.scores && (!filter || filter(e)));
  const per: Record<string, number> = {};
  for (const c of CRITERION_IDS) {
    per[c] = avg(entries.map((e) => e.scores!.scores.find((s) => s.criterion === c)?.score ?? NaN));
  }
  const overall = avg(Object.values(per).filter(Number.isFinite));
  return { per, overall, n: entries.length };
}

function runSection(run: RunSummary): string {
  const s = stats(run);
  const m = run.manifest;
  const out: string[] = [];
  out.push(`## ${m.runId}`);
  out.push("");
  out.push(`Model: \`${m.provider}:${m.model}\`${m.effort ? ` (effort ${m.effort})` : ""}, prompt version ${m.promptVersion}, ${m.createdAt}`);
  out.push("");
  out.push("### Automated checks");
  out.push("");
  out.push("| Check | Value |");
  out.push("| --- | --- |");
  out.push(`| Trees | ${s.trees} (${s.invalidTrees} failed tree validation) |`);
  out.push(`| Model calls | ${s.calls} (${s.failed} failed: schema, refusal or API error) |`);
  out.push(`| Root latency avg / p90 | ${fmt(avg(s.rootLatency) / 1000, 1)}s / ${fmt(pct(s.rootLatency, 90) / 1000, 1)}s |`);
  out.push(`| Expansion latency avg / p90 | ${fmt(avg(s.expandLatency) / 1000, 1)}s / ${fmt(pct(s.expandLatency, 90) / 1000, 1)}s |`);
  out.push(`| Children per root / expansion | ${fmt(s.rootChildren, 1)} / ${fmt(s.expandChildren, 1)} |`);
  out.push(`| Auto-mode choices | ${Object.entries(s.modes).map(([k, v]) => `${k} ${v}`).join(", ") || "–"} |`);
  out.push(`| Cost total / per expansion | ${usd(s.totalCost)} / ${usd(s.costPerExpansion)} |`);
  out.push("");

  if (s.failures.length) {
    out.push("<details><summary>Failed calls</summary>");
    out.push("");
    for (const f of s.failures) out.push(`- ${f.operation} "${f.node}"${f.path ? ` (${f.path} path, depth ${f.depth})` : ""}: ${f.error}`);
    out.push("");
    out.push("</details>");
    out.push("");
  }

  for (const judge of run.judges) {
    const all = judgeAverages(judge);
    out.push(`### Judge scores (${judge.judge}, ${all.n} trees)`);
    out.push("");
    out.push(`| Criterion | All | ${LEARNING_LEVELS.join(" | ")} |`);
    out.push(`| --- | --- | ${LEARNING_LEVELS.map(() => "---").join(" | ")} |`);
    const byLevel = LEARNING_LEVELS.map((l) => judgeAverages(judge, (e) => e.level === l));
    for (const c of CRITERION_IDS) {
      out.push(`| ${c} | ${fmt(all.per[c])} | ${byLevel.map((b) => fmt(b.per[c])).join(" | ")} |`);
    }
    out.push(`| **Average** | **${fmt(all.overall)}** | ${byLevel.map((b) => fmt(b.overall)).join(" | ")} |`);
    out.push("");
    out.push("| Topic | Level | Avg | Lowest criteria |");
    out.push("| --- | --- | --- | --- |");
    for (const e of judge.entries) {
      if (!e.ok || !e.scores) {
        out.push(`| ${e.topicId} | ${e.level} | – | ${e.error ?? "failed"} |`);
        continue;
      }
      const sc = e.scores.scores;
      const lowest = [...sc].sort((a, b) => a.score - b.score).slice(0, 2).map((x) => `${x.criterion} ${x.score}`);
      out.push(`| ${e.topicId} | ${e.level} | ${fmt(avg(sc.map((x) => x.score)))} | ${lowest.join(", ")} |`);
    }
    out.push("");
    const issues = judge.entries.flatMap((e) => (e.scores?.issues ?? []).map((i) => `- **${e.topicId} / ${e.level}:** ${i}`));
    if (issues.length) {
      out.push("<details><summary>Issues found by the judge</summary>");
      out.push("");
      out.push(...issues);
      out.push("");
      out.push("</details>");
      out.push("");
    }
  }
  if (!run.judges.length) out.push("_Not judged yet. Run `npm run lab:judge -- --run <folder>`._\n");
  return out.join("\n");
}

function comparison(runs: RunSummary[]): string {
  const out = ["## Comparison", "", "| Run | Model | Prompt | Judge avg | Failed calls | Expansion p90 | Cost / expansion |", "| --- | --- | --- | --- | --- | --- | --- |"];
  for (const run of runs) {
    const s = stats(run);
    const judge = run.judges[0];
    out.push(
      `| ${run.manifest.runId} | ${run.manifest.provider}:${run.manifest.model} | v${run.manifest.promptVersion} | ${judge ? fmt(judgeAverages(judge).overall) : "–"} | ${s.failed}/${s.calls} | ${fmt(pct(s.expandLatency, 90) / 1000, 1)}s | ${usd(s.costPerExpansion)} |`,
    );
  }
  out.push("", "Judge averages are only comparable when the same judge model scored each run.", "");
  return out.join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dirs = [
    ...(typeof args.run === "string" ? [args.run] : []),
    ...(typeof args.runs === "string" ? args.runs.split(",") : []),
  ].map((d) => path.resolve(d));
  if (!dirs.length) throw new Error("Pass --run <folder> or --runs <a>,<b>");
  const runs = await Promise.all(dirs.map(loadRun));
  const md = [
    "# Prompt lab report",
    "",
    runs.length > 1 ? comparison(runs) : "",
    ...runs.map(runSection),
  ].join("\n");
  const outFile = typeof args.out === "string" ? path.resolve(args.out) : path.join(dirs[0], "report.md");
  await writeFile(outFile, md);
  console.log(md);
  console.log(`\nSaved ${path.relative(process.cwd(), outFile)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
