import { ExplainRequest, readBody } from "@/lib/api";
import { providerFromEnv } from "@/lib/ai/providers";
import { ndjsonResponse, streamExplain } from "@/lib/ai/streaming";

/** Streams a node's explanation at a learning level, without changing the tree (NDJSON). */
export async function POST(request: Request) {
  const body = await readBody(request, ExplainRequest);
  if (!body.ok) return body.response;
  return ndjsonResponse(streamExplain(providerFromEnv(), { ...body.data, signal: request.signal }));
}
