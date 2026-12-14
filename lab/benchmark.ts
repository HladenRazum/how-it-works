import type { LearningLevel } from "@/lib/schema/node";

/**
 * Benchmark topics (spec 7.9). Each topic gets a root and two fixed expansion
 * paths. A path is a list of child positions, one per level: 0 is the first
 * child, -1 the last. Fixed positions keep runs comparable across prompts and
 * models even though the children's titles differ.
 */
export interface BenchmarkTopic {
  id: string;
  topic: string;
  expectedStrategy: string;
  highStakes?: boolean;
}

export const BENCHMARK_TOPICS: BenchmarkTopic[] = [
  { id: "jet-engine", topic: "How does a jet engine work?", expectedStrategy: "Components (physical machine)" },
  { id: "refrigerator", topic: "How does a refrigerator work?", expectedStrategy: "Components and cycle" },
  { id: "dns", topic: "How does DNS work?", expectedStrategy: "Process / protocol" },
  { id: "https", topic: "How does HTTPS keep data secure?", expectedStrategy: "Mechanism / protocol" },
  { id: "code-execution", topic: "How do computers execute code?", expectedStrategy: "Layers and stages" },
  { id: "js-promise", topic: "How does a JavaScript Promise work?", expectedStrategy: "Prerequisites-heavy" },
  { id: "machine-learning", topic: "How does machine learning work?", expectedStrategy: "Concepts and process" },
  { id: "inflation", topic: "How does inflation work?", expectedStrategy: "Causes, mechanisms, effects" },
  { id: "stock-market", topic: "How does the stock market work?", expectedStrategy: "Actors and mechanisms" },
  { id: "vaccines", topic: "How do vaccines work?", expectedStrategy: "Biological process (high-stakes)", highStakes: true },
  { id: "photosynthesis", topic: "How does photosynthesis work?", expectedStrategy: "Process and inputs/outputs" },
  { id: "gps", topic: "How does GPS find your location?", expectedStrategy: "Mechanism and components" },
  { id: "bill-to-law", topic: "How does a bill become law?", expectedStrategy: "Stages (non-technical process)" },
  { id: "compound-interest", topic: "How does compound interest work?", expectedStrategy: "Simple concept, shallow tree" },
  { id: "world-economy", topic: "How does the world economy work?", expectedStrategy: "Very broad topic" },
];

export const PATHS: Record<string, number[]> = {
  first: [0, 0, 0],
  last: [-1, -1, -1],
};

/**
 * Which paths to expand at each level. The spec asks for all three levels on
 * the root and at least one path; the default level gets both paths.
 */
export const DEFAULT_PATHS_BY_LEVEL: Record<LearningLevel, (keyof typeof PATHS)[]> = {
  like_im_5: ["first"],
  grown_up: ["first", "last"],
  expert: ["first"],
};
