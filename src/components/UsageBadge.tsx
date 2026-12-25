import type { TreeUsage } from "@/lib/client/storage";

/** For development: how many tokens this tree has used so far, and roughly what they cost. */
export function UsageBadge({ usage }: { usage: TreeUsage }) {
  const { calls, inputTokens, outputTokens, costUsd } = usage;
  const total = inputTokens + outputTokens;
  const cost = costUsd === null ? "cost unknown" : `≈ $${costUsd.toFixed(costUsd < 0.1 ? 4 : 2)}`;
  return (
    <div
      data-testid="usage"
      title="Only shown in development. Cancelled and failed calls are not counted. The cost is an estimate from lib/ai/pricing.ts."
      className="absolute left-4 top-3.5 rounded-[10px] border border-line bg-card px-3 py-[7px] text-xs text-mute"
    >
      <b className="font-semibold text-ink">{total.toLocaleString("en-US")} tokens</b> · {cost}
      <div className="text-[11px]">
        {inputTokens.toLocaleString("en-US")} in · {outputTokens.toLocaleString("en-US")} out · {calls}{" "}
        {calls === 1 ? "AI call" : "AI calls"}
      </div>
    </div>
  );
}
