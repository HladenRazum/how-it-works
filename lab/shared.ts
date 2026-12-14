import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { LEARNING_LEVEL_LABELS, type LearningLevel, type Tree } from "@/lib/schema/node";
import { contentFor } from "@/lib/tree";

export interface CallRecord {
  operation: "generate_tree" | "expand_node";
  node: string;
  path?: string;
  depth: number;
  ok: boolean;
  error?: string;
  validationIssues?: unknown;
  latencyMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number | null;
  childCount?: number;
  mode?: string;
}

export interface TreeRecord {
  topicId: string;
  topic: string;
  level: LearningLevel;
  provider: string;
  model: string;
  promptVersion: number;
  treeValid: boolean;
  treeIssues?: unknown;
  calls: CallRecord[];
  tree: Tree | null;
}

export interface RunManifest {
  runId: string;
  createdAt: string;
  provider: string;
  model: string;
  effort?: string;
  promptVersion: number;
  topics: string[];
  levels: LearningLevel[];
}

export async function writeJson(file: string, data: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + "\n");
}

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

export function treeFile(runDir: string, topicId: string, level: LearningLevel) {
  return path.join(runDir, "trees", topicId, `${level}.json`);
}

/** Renders a tree as an indented outline, for the judge and for humans. */
export function renderOutline(tree: Tree, level: LearningLevel): string {
  const lines: string[] = [
    `Topic: ${tree.topic}`,
    `Learning level: ${LEARNING_LEVEL_LABELS[level]}`,
    "",
  ];
  const walk = (id: string, indent: number) => {
    const node = tree.nodes[id];
    const text = contentFor(node, level);
    const pad = "  ".repeat(indent);
    const rel = node.relationship ? ` [${node.relationship.type}: "${node.relationship.label}"]` : "";
    const mode = node.decomposition_mode ? ` (children by ${node.decomposition_mode})` : "";
    lines.push(`${pad}- ${node.title} <${node.node_type}>${rel}${mode}`);
    if (text) {
      lines.push(`${pad}  Summary: ${text.summary}`);
      lines.push(`${pad}  Explanation: ${text.explanation.replace(/\s+/g, " ")}`);
      if (text.analogy) lines.push(`${pad}  Analogy: ${text.analogy}`);
      if (text.examples.length) lines.push(`${pad}  Examples: ${text.examples.join(" | ")}`);
    }
    if (node.inputs.length) lines.push(`${pad}  Inputs: ${node.inputs.join(", ")}`);
    if (node.outputs.length) lines.push(`${pad}  Outputs: ${node.outputs.join(", ")}`);
    for (const child of node.children) walk(child, indent + 1);
  };
  walk(tree.root_id, 0);
  return lines.join("\n");
}

export function parseArgs(argv: string[]) {
  const args: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const [key, inline] = a.slice(2).split("=", 2);
    if (inline !== undefined) args[key] = inline;
    else if (argv[i + 1] && !argv[i + 1].startsWith("--")) args[key] = argv[++i];
    else args[key] = true;
  }
  return args;
}

/** Runs tasks with a concurrency limit. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

export function errorInfo(err: unknown) {
  const e = err as { message?: string; issues?: unknown };
  return { error: e?.message ?? String(err), validationIssues: e?.issues };
}
