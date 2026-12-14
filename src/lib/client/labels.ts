import type { DecompositionMode, RequestedMode } from "@/lib/schema/node";

/** User-facing names for decomposition modes (walkthrough: Parts, Steps, Prerequisites). */
export const MODE_LABELS: Record<DecompositionMode, string> = {
  sub_parts: "Parts",
  mechanism: "Steps",
  prerequisites: "Prerequisites",
};

export const MODE_OPTIONS: { value: RequestedMode; label: string; hint: string }[] = [
  { value: "auto", label: "Let the AI choose", hint: "Recommended. Picks the split that fits." },
  { value: "sub_parts", label: "Parts", hint: "What it's made of" },
  { value: "mechanism", label: "Steps", hint: "How it happens, in order" },
  { value: "prerequisites", label: "Prerequisites", hint: "What to understand first" },
];
