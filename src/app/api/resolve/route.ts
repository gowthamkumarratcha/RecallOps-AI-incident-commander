import { connection, NextResponse } from "next/server";
import { ensureBank, getBankId, retainIncident } from "@/lib/hindsight";
import { ResolutionInputSchema } from "@/lib/schemas";

export const maxDuration = 60;

export async function POST(request: Request) {
  await connection();

  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = ResolutionInputSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid resolution payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const {
      bankStage,
      service,
      errorSummary,
      suggestedFix,
      outcome,
      actualFix,
      engineerNote,
    } = parsed.data;

    const bankId = getBankId(bankStage);
    const timestamp = new Date().toISOString();

    const outcomeGuidance =
      outcome === "failed"
        ? `WARNING - SUGGESTED FIX FAILED: "${suggestedFix}" did NOT resolve the outage and must NOT be repeated blindly.`
        : `VERIFIED FIX WORKED: "${suggestedFix}" resolved the incident.`;

    const retainedText = [
      `[LIVE-RESOLUTION ${timestamp}] Service: ${service} | Outcome: ${outcome.toUpperCase()}`,
      `Error Summary: ${errorSummary}`,
      outcomeGuidance,
      `Actual Fix Applied: ${actualFix}`,
      `Engineer Note: ${engineerNote}`,
    ].join(" | ");

    const metadata = {
      service,
      outcome,
      type: "resolution_feedback",
    };

    try {
      await retainIncident(bankStage, retainedText, metadata, {
        context: `resolution:${service}`,
        tags: [`service:${service}`, `outcome:${outcome}`, "resolution_feedback"],
        timestamp,
        async: false,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("404")) {
        await ensureBank(bankStage);
        await retainIncident(bankStage, retainedText, metadata, {
          context: `resolution:${service}`,
          tags: [`service:${service}`, `outcome:${outcome}`, "resolution_feedback"],
          timestamp,
          async: false,
        });
      } else {
        throw err;
      }
    }

    return NextResponse.json({
      status: "ok",
      bankId,
      retainedText,
      outcome,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { status: "error", error: message },
      { status: 500 }
    );
  }
}
