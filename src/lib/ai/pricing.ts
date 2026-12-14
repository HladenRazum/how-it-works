import type { Usage } from "@/lib/ai/types";

/**
 * USD per 1M tokens, standard rates, as published in December 2026.
 * Prices change: check each provider's pricing page before trusting a report.
 * Unknown models report a cost of null rather than a guess.
 */
export const PRICES: Record<string, { input: number; output: number }> = {
  "anthropic:claude-opus-5-5": { input: 4, output: 20 },
  "anthropic:claude-sonnet-5-5": { input: 2, output: 10 },
  "anthropic:claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "openai:gpt-6.3-astra": { input: 8, output: 40 },
  "openai:gpt-6.2-sol": { input: 2, output: 10 },
  "openai:gpt-6.1-terra": { input: 1, output: 5 },
  "openai:gpt-6-luna": { input: 0.1, output: 0.5 },
  // Gemini Developer API, paid tier. Free-tier calls in AI Studio cost nothing but are rate limited.
  // gemini-3.8-flash is announced to double to $1.50 / $7.50 on 1 January 2027.
  "gemini:gemini-4-argon": { input: 4, output: 20 },
  "gemini:gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini:gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "mock:mock-1": { input: 0, output: 0 },
};

export function estimateCost(provider: string, model: string, usage: Usage): number | null {
  const price = PRICES[`${provider}:${model}`];
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
