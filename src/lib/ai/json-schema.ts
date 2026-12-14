import { z } from "zod";

type JsonSchema = Record<string, unknown>;

/**
 * Converts a Zod schema to the strict JSON schema dialect that both Anthropic
 * and OpenAI structured outputs accept: every object closed
 * (additionalProperties: false) with every property required, and no
 * keywords that either provider rejects.
 */
export function toStrictJsonSchema(schema: z.ZodType): JsonSchema {
  const raw = z.toJSONSchema(schema, { target: "draft-2020-12", io: "output" }) as JsonSchema;
  delete raw.$schema;
  return strip(raw) as JsonSchema;
}

const UNSUPPORTED = new Set([
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
]);

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip);
  if (!node || typeof node !== "object") return node;
  const out: JsonSchema = {};
  for (const [key, value] of Object.entries(node)) {
    if (UNSUPPORTED.has(key)) continue;
    out[key] = strip(value);
  }
  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as object);
  }
  return out;
}
