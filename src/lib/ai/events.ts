import type {
  DecompositionMode,
  GeneratedNode,
  GenerationMetadata,
  LevelContent,
} from "@/lib/schema/node";

/**
 * Events the streaming API routes send to the browser, one JSON object per
 * line (NDJSON). Shared by the server (which emits them) and the client (which
 * applies them to the tree). See spec 7.10.
 */

/** Title and summary of a child that is still being written. */
export interface ChildPreview {
  index: number;
  title: string;
  summary: string;
}

/** What one AI call used. Only sent in development. */
export interface UsageEvent {
  type: "usage";
  inputTokens: number;
  outputTokens: number;
  /** Estimated, or null when the model's price is not known. */
  costUsd: number | null;
}

export type TreeEvent =
  /** The root as far as it has arrived; repeats as its text grows. */
  | { type: "root_partial"; root: Partial<GeneratedNode> }
  /** The root is complete and valid. */
  | { type: "root"; root: GeneratedNode; metadata: GenerationMetadata }
  | ChildEvents
  | { type: "done"; strategy: string; childCount: number }
  | UsageEvent
  | ErrorEvent;

export type ExpandEvent =
  | { type: "mode"; mode: DecompositionMode; reason: string; metadata: GenerationMetadata }
  | ChildEvents
  | { type: "done"; mode: DecompositionMode; reason: string; childCount: number }
  | UsageEvent
  | ErrorEvent;

export type ExplainEvent =
  | { type: "partial"; content: Partial<LevelContent> }
  | { type: "done"; content: LevelContent; metadata: GenerationMetadata }
  | UsageEvent
  | ErrorEvent;

type ChildEvents =
  | ({ type: "child_preview" } & ChildPreview)
  /** A child finished and passed validation. Index counts generated children, valid or not. */
  | { type: "child"; index: number; node: GeneratedNode }
  /** A child finished but failed validation; it is dropped. */
  | { type: "child_invalid"; index: number; message: string };

export interface ErrorEvent {
  type: "error";
  message: string;
  /** "refusal", "truncated", "invalid_json", "api", "validation" or "aborted". */
  kind: string;
}

export type AnyEvent = TreeEvent | ExpandEvent | ExplainEvent;
