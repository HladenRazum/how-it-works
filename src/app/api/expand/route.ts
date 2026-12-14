import { ExpandRequest, readBody } from "@/lib/api";
import { providerFromEnv } from "@/lib/ai/providers";
import { ndjsonResponse, streamExpand } from "@/lib/ai/streaming";

/** Streams a "Break it down" expansion: the chosen mode, then each child (NDJSON). */
export async function POST(request: Request) {
  const body = await readBody(request, ExpandRequest);
  if (!body.ok) return body.response;
  return ndjsonResponse(streamExpand(providerFromEnv(), { ...body.data, signal: request.signal }));
}
