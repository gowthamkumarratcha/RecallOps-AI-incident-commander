import { connection, NextResponse } from "next/server";
import {
  getBankId,
  listBankMemories,
  recallIncidents,
  reflectOnIncidents,
  resetDay1Bank,
} from "@/lib/hindsight";
import { BankStageSchema } from "@/lib/schemas";

export const maxDuration = 60;

export async function GET(request: Request) {
  await connection();

  try {
    const { searchParams } = new URL(request.url);
    const rawStage = searchParams.get("stage") ?? "day30";
    const stageParsed = BankStageSchema.safeParse(rawStage);

    if (!stageParsed.success) {
      return NextResponse.json(
        { error: `Invalid stage '${rawStage}'. Expected day1, day14, or day30.` },
        { status: 400 }
      );
    }

    const stage = stageParsed.data;
    const bankId = getBankId(stage);
    const query = searchParams.get("q")?.trim() ?? "";

    let listed;
    try {
      listed = await listBankMemories(stage, 50);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("404")) {
        return NextResponse.json({
          bankId,
          stage,
          total: 0,
          memories: [],
        });
      }
      throw err;
    }

    if (query.length > 0 && listed.total > 0) {
      const [recalled, reflected] = await Promise.all([
        recallIncidents(stage, query),
        reflectOnIncidents(stage, query),
      ]);

      return NextResponse.json({
        bankId,
        stage,
        total: listed.total,
        memories: recalled.results.length > 0 ? recalled.results : listed.items,
        reflection: reflected.text,
      });
    }

    return NextResponse.json({
      bankId,
      stage,
      total: listed.total,
      memories: listed.items,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  await connection();

  try {
    const { searchParams } = new URL(request.url);
    const rawStage = searchParams.get("stage") ?? "";
    const stageParsed = BankStageSchema.safeParse(rawStage);

    if (!stageParsed.success) {
      return NextResponse.json(
        { error: `Invalid stage '${rawStage}'. Only 'day1' may be reset.` },
        { status: 400 }
      );
    }

    if (stageParsed.data !== "day1") {
      return NextResponse.json(
        {
          error:
            "Only the 'day1' cold-start bank can be reset via DELETE /api/memory?stage=day1. Demo banks 'day14' and 'day30' are protected.",
        },
        { status: 403 }
      );
    }

    await resetDay1Bank();

    return NextResponse.json({
      status: "ok",
      bankId: getBankId("day1"),
      stage: "day1",
      count: 0,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ status: "error", error: message }, { status: 500 });
  }
}
