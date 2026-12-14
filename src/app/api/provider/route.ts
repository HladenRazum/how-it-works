import { connection } from "next/server";
import { providerFromEnv } from "@/lib/ai/providers";

/** Which provider and model the app is using, so the UI can say when it is the offline mock. */
export async function GET() {
  await connection();
  try {
    const provider = providerFromEnv();
    return Response.json({ provider: provider.id, model: provider.model });
  } catch (err) {
    return Response.json({ provider: null, error: err instanceof Error ? err.message : String(err) });
  }
}
