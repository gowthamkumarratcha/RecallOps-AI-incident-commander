import { connection, NextResponse } from "next/server";
import { buildAgentTrace, runRunbookSafetyTests } from "@/lib/agent-runner";
import {
  getBankId,
  recallIncidents,
  reflectOnIncidents,
} from "@/lib/hindsight";
import { diagnoseIncident } from "@/lib/llm";
import { IncidentInputSchema } from "@/lib/schemas";

export const maxDuration = 60;

function buildRecallQuery(input: {
  service: string;
  severity: string;
  recentCommit?: string;
  errorLog: string;
}): string {
  const parts = [
    `service: ${input.service}`,
    `severity: ${input.severity}`,
    input.recentCommit ? `commit: ${input.recentCommit}` : null,
    `error: ${input.errorLog.slice(0, 400)}`,
  ].filter(Boolean);

  return parts.join(" | ");
}

export async function POST(request: Request) {
  await connection();

  try {
    const triageStart = Date.now();
    const rawBody = await request.json().catch(() => null);
    const parsed = IncidentInputSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid incident payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const incident = parsed.data;
    const bankId = getBankId(incident.bankStage);
    const query = buildRecallQuery(incident);
    const triageDurationMs = Math.max(1, Date.now() - triageStart);

    const runStatelessTrack = async () => {
      return diagnoseIncident({ incident });
    };

    const runHindsightTrack = async () => {
      const recallStart = Date.now();
      let recallResponse;
      try {
        recallResponse = await recallIncidents(incident.bankStage, query);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("404")) {
          recallResponse = { results: [] };
        } else {
          throw err;
        }
      }
      const recallLatencyMs = Date.now() - recallStart;

      const recalledMemories = recallResponse.results ?? [];
      let reflectionText: string | null = null;
      let reflectLatencyMs = 0;
      let reflectResponse = null;

      // Skip reflect when 0 memories exist (e.g., Day 1 Cold Start)
      if (recalledMemories.length > 0) {
        const reflectStart = Date.now();
        reflectResponse = await reflectOnIncidents(
          incident.bankStage,
          `Incident in ${inputSummary(incident)}. Error: ${incident.errorLog.slice(
            0,
            400
          )}. What is the likely root cause, which past incident IDs match, what previously FAILED or must be avoided, and what exact commands work?`
        );
        reflectLatencyMs = Date.now() - reflectStart;
        reflectionText = reflectResponse.text?.trim() || null;
      }

      const hindsightDiagnosis = await diagnoseIncident({
        incident,
        recall: recallResponse,
        reflect: reflectResponse,
      });

      return {
        diagnosis: hindsightDiagnosis,
        recalledRaw: recalledMemories,
        memoryTrace: {
          bankId,
          stage: incident.bankStage,
          memoryCount: recalledMemories.length,
          recalledMemories: recalledMemories.map((item) => ({
            id: item.id,
            text: item.text,
            type: item.type ?? null,
            context: item.context ?? null,
            documentId: item.document_id ?? null,
            metadata: item.metadata ?? null,
            tags: item.tags ?? null,
            occurredStart: item.occurred_start ?? null,
            score: item.scores?.final ?? null,
          })),
          reflectionText,
          recallLatencyMs,
          reflectLatencyMs,
        },
      };
    };

    const [stateless, hindsightTrack] = await Promise.all([
      runStatelessTrack(),
      runHindsightTrack(),
    ]);

    const safetyStart = Date.now();
    const statelessTests = runRunbookSafetyTests(
      incident.service,
      stateless,
      hindsightTrack.recalledRaw
    );
    const hindsightTests = runRunbookSafetyTests(
      incident.service,
      hindsightTrack.diagnosis,
      hindsightTrack.recalledRaw
    );
    const safetyDurationMs = Math.max(1, Date.now() - safetyStart);

    const agentTrace = buildAgentTrace({
      incident,
      bankStage: incident.bankStage,
      triageDurationMs,
      recallLatencyMs: hindsightTrack.memoryTrace.recallLatencyMs,
      reflectLatencyMs: hindsightTrack.memoryTrace.reflectLatencyMs,
      memoryCount: hindsightTrack.memoryTrace.memoryCount,
      reflectionText: hindsightTrack.memoryTrace.reflectionText,
      hindsightDiagnosis: hindsightTrack.diagnosis,
      statelessTests,
      hindsightTests,
      safetyDurationMs,
    });

    return NextResponse.json({
      stateless,
      hindsight: hindsightTrack.diagnosis,
      memoryTrace: hindsightTrack.memoryTrace,
      agentTrace,
      tests: {
        stateless: statelessTests,
        hindsight: hindsightTests,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function inputSummary(incident: {
  service: string;
  severity: string;
  recentCommit?: string;
}): string {
  return `${incident.service} (${incident.severity})${
    incident.recentCommit ? ` after commit ${incident.recentCommit}` : ""
  }`;
}
