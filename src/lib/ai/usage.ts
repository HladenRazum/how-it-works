import type { UsageEvent } from "@/lib/ai/events";
import { estimateCost } from "@/lib/ai/pricing";
import type { ModelProvider } from "@/lib/ai/types";

/**
 * Runs an operation and adds one event with the tokens its AI call used. The event goes out as soon as
 * the reply is complete, before the operation's last events, so it arrives even if the reply turns out invalid.
 */
export async function* withUsage<T>(
  provider: ModelProvider,
  run: (provider: ModelProvider) => AsyncGenerator<T>,
): AsyncGenerator<T | UsageEvent> {
  let unsent: UsageEvent | null = null;

  // Behaves exactly like the real provider, but notes the usage when a reply finishes.
  const watched: ModelProvider = {
    id: provider.id,
    model: provider.model,
    generateStructured: (req) => provider.generateStructured(req),
    async *streamStructured(req) {
      const response = yield* provider.streamStructured(req);
      const costUsd = estimateCost(provider.id, provider.model, response.usage);
      unsent = { type: "usage", ...response.usage, costUsd };
      return response;
    },
  };

  for await (const event of run(watched)) {
    if (unsent) {
      yield unsent;
      unsent = null;
    }
    yield event;
  }
}
