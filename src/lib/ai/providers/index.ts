import type { ModelProvider } from "@/lib/ai/types";
import { AnthropicProvider, type AnthropicEffort } from "@/lib/ai/providers/anthropic";
import { type GeminiEffort, GeminiProvider } from "@/lib/ai/providers/gemini";
import { MockProvider } from "@/lib/ai/providers/mock";
import { OpenAIProvider, type OpenAIEffort } from "@/lib/ai/providers/openai";

export const PROVIDER_IDS = ["anthropic", "openai", "gemini", "mock"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/**
 * Builds a provider from a spec such as "anthropic", "anthropic:claude-sonnet-5-5"
 * "openai:gpt-6.2-sol" or "gemini:gemini-3.8-flash". Keys come from the environment
 * (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY), never from code.
 */
export function createProvider(
  spec: string,
  options: { effort?: string; mockDelayMs?: number } = {},
): ModelProvider {
  const [id, ...rest] = spec.split(":");
  const model = rest.join(":") || undefined;
  switch (id) {
    case "anthropic":
      return new AnthropicProvider({ model, effort: options.effort as AnthropicEffort | undefined });
    case "openai":
      return new OpenAIProvider({ model, effort: options.effort as OpenAIEffort | undefined });
    case "gemini":
      return new GeminiProvider({ model, effort: options.effort as GeminiEffort | undefined });
    case "mock":
      return new MockProvider({ delayMs: options.mockDelayMs });
    default:
      throw new Error(`Unknown provider "${id}". Use one of: ${PROVIDER_IDS.join(", ")}`);
  }
}

/**
 * The provider the web app uses. HIW_PROVIDER picks one explicitly (same spec
 * format as the lab, e.g. "anthropic:claude-sonnet-5-5"); HIW_EFFORT sets its
 * effort. Without it, the first provider with a key in the environment wins,
 * and with no keys at all the app runs on the offline mock.
 */
export function providerFromEnv(env: Record<string, string | undefined> = process.env): ModelProvider {
  const spec =
    env.HIW_PROVIDER?.trim() ||
    (env.ANTHROPIC_API_KEY
      ? "anthropic"
      : env.OPENAI_API_KEY
        ? "openai"
        : env.GEMINI_API_KEY
          ? "gemini"
          : "mock");
  return createProvider(spec, { effort: env.HIW_EFFORT || undefined, mockDelayMs: 30 });
}
