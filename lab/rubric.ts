import { z } from "zod";

/** Scoring rubric (spec 7.9). Each criterion is scored 1 to 5. */
export const CRITERIA = {
  accuracy: "No factual errors at any level.",
  decomposition_fit: "The strategy matches the topic (components vs. stages vs. causes).",
  granularity: "Each step is a meaningful but digestible move down; no trivial or huge jumps.",
  non_duplication: "No sibling or cross-level duplicates.",
  context_consistency: "Deep nodes still clearly serve the original question.",
  explanation_clarity: "A beginner understands each summary without other nodes.",
  relationship_labels: "Labels are accurate and informative.",
  level_fit: "The text clearly matches the selected learning level, and simpler levels stay accurate.",
} as const;
export type Criterion = keyof typeof CRITERIA;
export const CRITERION_IDS = Object.keys(CRITERIA) as Criterion[];

const CriterionId = z.enum(CRITERION_IDS as [Criterion, ...Criterion[]]);

export const JudgeScoresWire = z.object({
  scores: z.array(
    z.object({
      criterion: CriterionId,
      score: z.number(),
      reason: z.string(),
    }),
  ),
  /** Concrete problems worth fixing in the prompts, each naming the node. */
  issues: z.array(z.string()),
});

export const JudgeScores = JudgeScoresWire.extend({
  scores: z
    .array(
      z.object({
        criterion: CriterionId,
        score: z.number().int().min(1).max(5),
        reason: z.string(),
      }),
    )
    .refine((s) => CRITERION_IDS.every((c) => s.some((x) => x.criterion === c)), {
      message: "Every criterion must be scored",
    }),
});
export type JudgeScores = z.infer<typeof JudgeScores>;

export function judgeSystemPrompt(): string {
  const rubric = CRITERION_IDS.map((c) => `- ${c}: a 5 means: ${CRITERIA[c]}`).join("\n");
  return `You are a strict reviewer of AI-generated knowledge trees for a learning app. Score the tree from 1 (poor) to 5 (excellent) on each criterion. Be critical: reserve 5 for work with no real problems, and give a 3 when there are noticeable flaws.

Criteria:
${rubric}

For each criterion give one sentence of reasoning that points to specific nodes. Then list concrete issues (factual errors, duplicates, vague labels, jumps in granularity, text that does not fit the level), each naming the node. Return an empty list if there are none.`;
}
