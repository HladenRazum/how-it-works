import { readBody, TreeRequest } from "@/lib/api";
import { providerFromEnv } from "@/lib/ai/providers";
import { ndjsonResponse, streamTree } from "@/lib/ai/streaming";

/** Streams a new tree: the root, then each child as it is generated (NDJSON). */
export async function POST(request: Request) {
  const body = await readBody(request, TreeRequest);
  if (!body.ok) return body.response;
  return ndjsonResponse(streamTree(providerFromEnv(), { ...body.data, signal: request.signal }));
}
