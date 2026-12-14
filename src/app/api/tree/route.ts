import { readBody, streamWithProvider, TreeRequest } from "@/lib/api";
import { streamTree } from "@/lib/ai/streaming";

/** Streams a new tree: the root, then each child as it is generated (NDJSON). */
export async function POST(request: Request) {
  const body = await readBody(request, TreeRequest);
  if (!body.ok) return body.response;
  return streamWithProvider((provider) => streamTree(provider, { ...body.data, signal: request.signal }));
}
