/**
 * Prompt lab: generate benchmark trees.
 *
 *   npm run lab -- --provider anthropic:claude-opus-5-5
 *   npm run lab -- --provider openai:gpt-6.2-sol --topics dns,inflation --levels grown_up
 *   npm run lab -- --provider gemini:gemini-3.8-flash --topics dns --levels grown_up
 *   npm run lab -- --provider mock            (offline, no keys, no cost)
 *
 * For every topic and level: generate the root, then expand the fixed paths
 * three levels deep. Every reply is validated with Zod. Trees and per-call
 * stats are saved under lab/runs/<run-id>/ for review, judging and reporting.
 */
import "./env";
import path from "node:path";
import { expandNode, generateTree } from "@/lib/ai/operations";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { createProvider } from "@/lib/ai/providers";
import type { ModelProvider } from "@/lib/ai/types";
import { LEARNING_LEVELS, LearningLevel, type RequestedMode, Tree } from "@/lib/schema/node";
import { addChildren, createTree, nodeContext } from "@/lib/tree";
import { BENCHMARK_TOPICS, type BenchmarkTopic, DEFAULT_PATHS_BY_LEVEL, PATHS } from "./benchmark";
import {
  type CallRecord,
  errorInfo,
  parseArgs,
  pool,
  type RunManifest,
  type TreeRecord,
  treeFile,
  writeJson,
} from "./shared";

async function buildTree(
  provider: ModelProvider,
  topic: BenchmarkTopic,
  level: LearningLevel,
  mode: RequestedMode,
): Promise<TreeRecord> {
  const calls: CallRecord[] = [];
  const record: TreeRecord = {
    topicId: topic.id,
    topic: topic.topic,
    level,
    provider: provider.id,
    model: provider.model,
    promptVersion: PROMPT_VERSION,
    treeValid: false,
    calls,
    tree: null,
  };

  let tree: Tree;
  try {
    const res = await generateTree(provider, { topic: topic.topic, level });
    tree = createTree(topic.topic, level, res.data, res.metadata);
    calls.push({
      operation: "generate_tree",
      node: res.data.root.title,
      depth: 0,
      ok: true,
      latencyMs: res.latencyMs,
      inputTokens: res.usage.inputTokens,
      outputTokens: res.usage.outputTokens,
      costUsd: res.costUsd,
      childCount: res.data.children.length,
    });
  } catch (err) {
    calls.push({ operation: "generate_tree", node: topic.topic, depth: 0, ok: false, ...errorInfo(err) });
    return record;
  }

  for (const pathName of DEFAULT_PATHS_BY_LEVEL[level]) {
    let currentId = tree.root_id;
    for (const [i, position] of PATHS[pathName].entries()) {
      const parent = tree.nodes[currentId];
      if (!parent.children.length) break;
      const index = position < 0 ? parent.children.length + position : position;
      const targetId = parent.children[Math.min(index, parent.children.length - 1)];
      const target = tree.nodes[targetId];
      // Paths can share a node (e.g. a one-child level); expand each node once.
      if (!target.children.length) {
        try {
          const res = await expandNode(provider, {
            context: nodeContext(tree, targetId, level),
            level,
            mode,
          });
          addChildren(tree, targetId, res.data, res.metadata);
          calls.push({
            operation: "expand_node",
            node: target.title,
            path: pathName,
            depth: i + 1,
            ok: true,
            latencyMs: res.latencyMs,
            inputTokens: res.usage.inputTokens,
            outputTokens: res.usage.outputTokens,
            costUsd: res.costUsd,
            childCount: res.data.children.length,
            mode: res.data.mode,
          });
        } catch (err) {
          calls.push({
            operation: "expand_node",
            node: target.title,
            path: pathName,
            depth: i + 1,
            ok: false,
            ...errorInfo(err),
          });
          break;
        }
      }
      currentId = targetId;
    }
  }

  const check = Tree.safeParse(tree);
  record.treeValid = check.success;
  if (!check.success) record.treeIssues = check.error.issues;
  record.tree = tree;
  return record;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const providerSpec = String(args.provider ?? "mock");
  const effort = typeof args.effort === "string" ? args.effort : undefined;
  const provider = createProvider(providerSpec, { effort });
  const topicIds = typeof args.topics === "string" ? args.topics.split(",") : null;
  const topics = topicIds ? BENCHMARK_TOPICS.filter((t) => topicIds.includes(t.id)) : BENCHMARK_TOPICS;
  if (topicIds && topics.length !== topicIds.length) {
    const known = BENCHMARK_TOPICS.map((t) => t.id).join(", ");
    throw new Error(`Unknown topic id in --topics. Known ids: ${known}`);
  }
  const levels =
    typeof args.levels === "string"
      ? args.levels.split(",").map((l) => LearningLevel.parse(l))
      : [...LEARNING_LEVELS];
  const mode = (typeof args.mode === "string" ? args.mode : "auto") as RequestedMode;
  const concurrency = Number(args.concurrency ?? 4);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const runId = String(args.name ?? `${stamp}_${provider.id}_${provider.model}_p${PROMPT_VERSION}`);
  const runDir = path.resolve(String(args.out ?? "lab/runs"), runId);

  const manifest: RunManifest = {
    runId,
    createdAt: new Date().toISOString(),
    provider: provider.id,
    model: provider.model,
    effort,
    promptVersion: PROMPT_VERSION,
    topics: topics.map((t) => t.id),
    levels,
  };
  await writeJson(path.join(runDir, "manifest.json"), manifest);

  const jobs = topics.flatMap((topic) => levels.map((level) => ({ topic, level })));
  console.log(`Run ${runId}: ${jobs.length} trees with ${provider.id}:${provider.model}`);

  let done = 0;
  await pool(jobs, concurrency, async ({ topic, level }) => {
    const record = await buildTree(provider, topic, level, mode);
    await writeJson(treeFile(runDir, topic.id, level), record);
    const failed = record.calls.filter((c) => !c.ok).length;
    console.log(
      `[${++done}/${jobs.length}] ${topic.id} ${level}: ${record.calls.length} calls` +
        (failed ? `, ${failed} failed` : "") +
        (record.tree && !record.treeValid ? ", tree INVALID" : ""),
    );
  });

  console.log(`\nSaved to ${path.relative(process.cwd(), runDir)}`);
  console.log(`Next: npm run lab:judge -- --run ${path.relative(process.cwd(), runDir)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
