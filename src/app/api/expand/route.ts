import { ExpandRequest, readBody, streamWithProvider } from "@/lib/api";
import { streamExpand } from "@/lib/ai/streaming";

/** Streams a "Break it down" expansion: the chosen mode, then each child (NDJSON). */
export async function POST(request: Request) {
  const body = await readBody(request, ExpandRequest);
  if (!body.ok) return body.response;
  return streamWithProvider((provider) => streamExpand(provider, { ...body.data, signal: request.signal }));
}
