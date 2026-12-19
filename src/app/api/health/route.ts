import { connection, NextResponse } from "next/server";
import { checkHindsightHealth } from "@/lib/hindsight";
import { getLlmMode } from "@/lib/llm";

export async function GET() {
  await connection();

  const health = await checkHindsightHealth();
  const llmMode = getLlmMode();

  return NextResponse.json({
    status: "ok",
    hindsightConnected: health.connected,
    hindsightUrl: health.url,
    llmMode,
    ...(health.error ? { error: health.error } : {}),
  });
}
