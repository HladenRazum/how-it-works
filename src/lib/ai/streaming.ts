import type { z } from "zod";
import type { ChildPreview, ErrorEvent, ExpandEvent, ExplainEvent, TreeEvent } from "@/lib/ai/events";
import { parsePartialJson } from "@/lib/ai/partial-json";
import {
  expandSystemPrompt,
  expandUserPrompt,
  type ExplanationStyle,
  explainSystemPrompt,
  type NodeContext,
  PROMPT_VERSION,
  rootSystemPrompt,
  rootUserPrompt,
} from "@/lib/ai/prompts";
import { type ModelProvider, ProviderError, type StructuredRequest } from "@/lib/ai/types";
import {
  DecompositionMode,
  ExpansionWire,
  Explanation,
  ExplanationWire,
  GeneratedNode,
  type GenerationMetadata,
  type LearningLevel,
  type RequestedMode,
  RootGenerationWire,
} from "@/lib/schema/node";

/**
 * Streaming versions of the operations in operations.ts (spec 7.10).
 *
 * Each one turns the provider's stream of JSON text into events: a child is
 * previewed once its title and summary are complete, then validated with Zod
 * when it is finished. An invalid child is dropped and reported instead of
 * failing the whole generation.
 */

type Snapshot = Record<string, unknown>;

function metadataFor(
  provider: ModelProvider,
  operation: GenerationMetadata["operation"],
  level: LearningLevel,
  requestedMode?: RequestedMode,
): GenerationMetadata {
  return {
    provider: provider.id,
    model: provider.model,
    prompt_version: PROMPT_VERSION,
    operation,
    learning_level: level,
    ...(requestedMode ? { requested_mode: requestedMode } : {}),
    created_at: new Date().toISOString(),
  };
}

/** Yields a parsed snapshot after every chunk, then the final JSON with final=true. */
async function* snapshots<T extends z.ZodType>(
  provider: ModelProvider,
  req: StructuredRequest<T>,
): AsyncGenerator<{ value: Snapshot; final: boolean }> {
  const stream = provider.streamStructured(req);
  let text = "";
  for (;;) {
    const step = await stream.next();
    if (step.done) {
      const json = step.value.json;
      yield { value: (json && typeof json === "object" ? json : {}) as Snapshot, final: true };
      return;
    }
    text += step.value;
    const parsed = parsePartialJson(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      yield { value: parsed as Snapshot, final: false };
    }
  }
}

function toErrorEvent(err: unknown): ErrorEvent {
  if (err instanceof ProviderError) return { type: "error", message: err.message, kind: err.kind };
  if (err instanceof Error && (err.name === "AbortError" || err.name === "APIUserAbortError")) {
    return { type: "error", message: "Cancelled", kind: "aborted" };
  }
  return { type: "error", message: err instanceof Error ? err.message : String(err), kind: "api" };
}

/** Tracks the children array of a streaming reply and turns it into child events. */
class ChildTracker {
  private previewed = new Set<number>();
  private finished = 0;
  valid = 0;

  *update(children: unknown, final: boolean) {
    if (!Array.isArray(children)) return;
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as Record<string, unknown> | undefined;
      if (!child || typeof child !== "object") continue;
      const complete = final || i < children.length - 1;
      // Fields arrive in schema order: once "explanation" has started, title and summary are complete.
      const headerDone = complete || "explanation" in child;
      if (headerDone && !this.previewed.has(i) && typeof child.title === "string") {
        this.previewed.add(i);
        const preview: ChildPreview = {
          index: i,
          title: child.title,
          summary: typeof child.summary === "string" ? child.summary : "",
        };
        yield { type: "child_preview" as const, ...preview };
      }
      if (complete && i >= this.finished) {
        this.finished = i + 1;
        const parsed = GeneratedNode.safeParse(child);
        if (parsed.success) {
          this.valid++;
          yield { type: "child" as const, index: i, node: parsed.data };
        } else {
          const message = parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ");
          console.warn(`[stream] dropped invalid child ${i}: ${message}`);
          yield { type: "child_invalid" as const, index: i, message };
        }
      }
    }
  }
}

export async function* streamTree(
  provider: ModelProvider,
  input: { topic: string; level: LearningLevel; objective?: string; signal?: AbortSignal },
): AsyncGenerator<TreeEvent> {
  const metadata = metadataFor(provider, "generate_tree", input.level);
  const children = new ChildTracker();
  let rootSent = false;
  let lastPartial = "";
  let strategy = "";
  try {
    for await (const { value, final } of snapshots(provider, {
      name: "root_generation",
      system: rootSystemPrompt(input.level),
      prompt: rootUserPrompt(input.topic, input.objective),
      wireSchema: RootGenerationWire,
      signal: input.signal,
    })) {
      if (typeof value.strategy === "string") strategy = value.strategy;
      const root = value.root as Record<string, unknown> | undefined;
      if (!rootSent && root && typeof root === "object") {
        const complete = final || "children" in value;
        if (complete) {
          const parsed = GeneratedNode.safeParse(root);
          if (!parsed.success) {
            yield { type: "error", kind: "validation", message: "The root node was not valid." };
            return;
          }
          rootSent = true;
          yield { type: "root", root: parsed.data, metadata };
        } else {
          const json = JSON.stringify(root);
          if (json !== lastPartial && typeof root.title === "string") {
            lastPartial = json;
            yield { type: "root_partial", root: root as Partial<GeneratedNode> };
          }
        }
      }
      if (rootSent) yield* children.update(value.children, final);
    }
    if (!rootSent) {
      yield { type: "error", kind: "validation", message: "The reply had no root node." };
      return;
    }
    if (children.valid === 0) {
      yield { type: "error", kind: "validation", message: "No valid child nodes came back." };
      return;
    }
    yield { type: "done", strategy, childCount: children.valid };
  } catch (err) {
    yield toErrorEvent(err);
  }
}

export async function* streamExpand(
  provider: ModelProvider,
  input: { context: NodeContext; level: LearningLevel; mode: RequestedMode; signal?: AbortSignal },
): AsyncGenerator<ExpandEvent> {
  const metadata = metadataFor(provider, "expand_node", input.level, input.mode);
  const children = new ChildTracker();
  let modeSent: { mode: DecompositionMode; reason: string } | null = null;
  try {
    for await (const { value, final } of snapshots(provider, {
      name: "expansion",
      system: expandSystemPrompt(input.level, input.mode),
      prompt: expandUserPrompt(input.context),
      wireSchema: ExpansionWire,
      signal: input.signal,
    })) {
      if (!modeSent && (final || "children" in value)) {
        const mode = DecompositionMode.safeParse(value.mode);
        if (!mode.success) {
          yield { type: "error", kind: "validation", message: "The reply had no valid mode." };
          return;
        }
        if (input.mode !== "auto" && mode.data !== input.mode) {
          console.warn(`[stream] asked for ${input.mode}, model returned ${mode.data}`);
        }
        modeSent = { mode: mode.data, reason: typeof value.mode_reason === "string" ? value.mode_reason : "" };
        yield { type: "mode", ...modeSent, metadata };
      }
      if (modeSent) yield* children.update(value.children, final);
    }
    if (!modeSent || children.valid === 0) {
      yield { type: "error", kind: "validation", message: "No valid child nodes came back." };
      return;
    }
    yield { type: "done", ...modeSent, childCount: children.valid };
  } catch (err) {
    yield toErrorEvent(err);
  }
}

export async function* streamExplain(
  provider: ModelProvider,
  input: { context: NodeContext; level: LearningLevel; style: ExplanationStyle; signal?: AbortSignal },
): AsyncGenerator<ExplainEvent> {
  const metadata = metadataFor(provider, "explain_node", input.level);
  let last = "";
  try {
    for await (const { value, final } of snapshots(provider, {
      name: "explanation",
      system: explainSystemPrompt(input.level, input.style),
      prompt: expandUserPrompt(input.context),
      wireSchema: ExplanationWire,
      signal: input.signal,
    })) {
      if (final) {
        const parsed = Explanation.safeParse(value);
        if (!parsed.success) {
          yield { type: "error", kind: "validation", message: "The explanation was not valid." };
          return;
        }
        yield { type: "done", content: parsed.data, metadata };
        return;
      }
      const json = JSON.stringify(value);
      if (json !== last) {
        last = json;
        yield { type: "partial", content: value };
      }
    }
  } catch (err) {
    yield toErrorEvent(err);
  }
}

/** Serializes events as NDJSON into a streaming HTTP response. */
export function ndjsonResponse(events: AsyncGenerator<unknown>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const step = await events.next();
        if (step.done) controller.close();
        else controller.enqueue(encoder.encode(JSON.stringify(step.value) + "\n"));
      } catch (err) {
        controller.enqueue(encoder.encode(JSON.stringify(toErrorEvent(err)) + "\n"));
        controller.close();
      }
    },
    async cancel() {
      await events.return(undefined);
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
