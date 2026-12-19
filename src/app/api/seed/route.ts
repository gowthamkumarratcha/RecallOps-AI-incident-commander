import { connection, NextResponse } from "next/server";
import { z } from "zod";
import {
  ensureBank,
  listBankMemories,
  retainIncidentBatch,
} from "@/lib/hindsight";
import { BankStageSchema, type BankStage } from "@/lib/schemas";
import { DAY14_INCIDENTS, DAY30_INCIDENTS } from "@/lib/seed-data";

export const maxDuration = 60;

const SeedRequestSchema = z.object({
  force: z.boolean().optional().default(false),
  stages: z.array(BankStageSchema).optional(),
});

const ALL_STAGES: BankStage[] = ["day1", "day14", "day30"];

export async function POST(request: Request) {
  await connection();

  try {
    const rawBody = await request.json().catch(() => ({}));
    const parsed = SeedRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid seed request payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { force, stages } = parsed.data;
    const targetStages = new Set<BankStage>(
      stages && stages.length > 0 ? stages : ALL_STAGES
    );

    // Ensure all 3 banks exist with SRE Incident Commander configuration
    await Promise.all(ALL_STAGES.map((stage) => ensureBank(stage)));

    const counts: Record<BankStage, { count: number }> = {
      day1: { count: 0 },
      day14: { count: 0 },
      day30: { count: 0 },
    };

    for (const stage of ALL_STAGES) {
      const current = await listBankMemories(stage, 1);

      if (stage === "day1") {
        // Keep Day 1 empty (0 memories) so Cold Start baseline remains authentic
        counts.day1 = { count: current.total };
        continue;
      }

      if (targetStages.has(stage) && (force || current.total === 0)) {
        const dataset = stage === "day14" ? DAY14_INCIDENTS : DAY30_INCIDENTS;
        await retainIncidentBatch(stage, dataset, { async: false });
        const updated = await listBankMemories(stage, 1);
        counts[stage] = { count: updated.total };
      } else {
        counts[stage] = { count: current.total };
      }
    }

    return NextResponse.json({
      status: "ok",
      banks: counts,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { status: "error", error: message },
      { status: 500 }
    );
  }
}
