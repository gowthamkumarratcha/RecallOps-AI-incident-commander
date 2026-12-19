import { afterEach, describe, expect, it } from "vitest";
import { buildAgentTrace, runRunbookSafetyTests } from "@/lib/agent-runner";
import { diagnoseIncident } from "@/lib/llm";
import {
  DiagnosisResultSchema,
  IncidentInputSchema,
  ResolutionInputSchema,
} from "@/lib/schemas";
import {
  DAY14_INCIDENTS,
  DAY30_INCIDENTS,
  OUTAGE_PRESETS,
} from "@/lib/seed-data";

describe("RecallOps Zod Schemas", () => {
  it("accepts valid IncidentInput and rejects empty fields", () => {
    const valid = IncidentInputSchema.safeParse({
      bankStage: "day30",
      service: "checkout-api",
      severity: "SEV-1",
      errorLog: "FATAL: 53300 remaining connection slots are reserved",
      recentCommit: "d8e21a",
    });
    expect(valid.success).toBe(true);

    const invalidStage = IncidentInputSchema.safeParse({
      bankStage: "day99",
      service: "checkout-api",
      severity: "SEV-1",
      errorLog: "err",
    });
    expect(invalidStage.success).toBe(false);

    const missingLog = IncidentInputSchema.safeParse({
      bankStage: "day1",
      service: "checkout-api",
      severity: "SEV-1",
      errorLog: "   ",
    });
    expect(missingLog.success).toBe(false);
  });

  it("accepts valid ResolutionInput and rejects invalid outcome", () => {
    const valid = ResolutionInputSchema.safeParse({
      bankStage: "day14",
      service: "auth-jwt-svc",
      errorSummary: "401 Unauthorized after key rotation",
      suggestedFix: "kubectl rollout undo deployment/auth-jwt-svc",
      outcome: "failed",
      actualFix: "redis-cli DEL jwks:public_keys:v2",
      engineerNote: "Rollback did not clear Redis JWKS cache.",
    });
    expect(valid.success).toBe(true);

    const invalidOutcome = ResolutionInputSchema.safeParse({
      bankStage: "day14",
      service: "auth-jwt-svc",
      errorSummary: "401",
      suggestedFix: "rollback",
      outcome: "partial",
      actualFix: "redis-cli DEL jwks:public_keys:v2",
      engineerNote: "note",
    });
    expect(invalidOutcome.success).toBe(false);
  });

  it("validates DiagnosisResult confidence bounds and required arrays", () => {
    const valid = DiagnosisResultSchema.safeParse({
      rootCause: "PgBouncer connection pool exhaustion",
      confidence: 0.92,
      remediationSteps: ["Run RECONNECT on PgBouncer"],
      commands: ["psql -p 6432 pgbouncer -c 'RECONNECT;'"],
      warnings: ["Never restart pods at peak traffic"],
      citedIncidents: ["INC-107"],
      latencyMs: 420,
      mode: "groq",
    });
    expect(valid.success).toBe(true);

    const outOfRangeConfidence = DiagnosisResultSchema.safeParse({
      rootCause: "OOM",
      confidence: 1.5,
      remediationSteps: [],
      commands: [],
      warnings: [],
      citedIncidents: [],
      latencyMs: 10,
      mode: "preview-fallback",
    });
    expect(outOfRangeConfidence.success).toBe(false);
  });
});

describe("RecallOps Seed Dataset Integrity", () => {
  it("defines 3 complete OUTAGE_PRESETS with non-empty fields", () => {
    expect(OUTAGE_PRESETS).toHaveLength(3);
    const ids = new Set<string>();

    for (const preset of OUTAGE_PRESETS) {
      expect(preset.id.trim().length).toBeGreaterThan(0);
      expect(preset.title.trim().length).toBeGreaterThan(0);
      expect(preset.service.trim().length).toBeGreaterThan(0);
      expect(preset.severity.trim().length).toBeGreaterThan(0);
      expect(preset.recentCommit.trim().length).toBeGreaterThan(0);
      expect(preset.errorLog.trim().length).toBeGreaterThan(0);
      ids.add(preset.id);
    }

    expect(ids.size).toBe(3);
  });

  it("defines 5 unique DAY14_INCIDENTS and 20 unique DAY30_INCIDENTS", () => {
    expect(DAY14_INCIDENTS).toHaveLength(5);
    expect(DAY30_INCIDENTS).toHaveLength(20);

    const checkDataset = (items: typeof DAY30_INCIDENTS) => {
      const docIds = new Set<string>();
      for (const item of items) {
        expect(item.document_id).toBeTruthy();
        expect(typeof item.content).toBe("string");
        expect((item.content as string).length).toBeGreaterThan(40);
        expect(item.metadata?.service).toBeTruthy();
        expect(item.metadata?.incident_id).toBe(item.document_id);
        docIds.add(item.document_id!);
      }
      expect(docIds.size).toBe(items.length);
    };

    checkDataset(DAY14_INCIDENTS);
    checkDataset(DAY30_INCIDENTS);
  });
});

describe("diagnoseIncident() preview-fallback behavior", () => {
  const originalGroqKey = process.env.GROQ_API_KEY;

  afterEach(() => {
    if (originalGroqKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalGroqKey;
    }
  });

  it("incorporates recalled memories and reflection text when GROQ_API_KEY is unset", async () => {
    process.env.GROQ_API_KEY = "";

    const incident = {
      bankStage: "day30" as const,
      service: OUTAGE_PRESETS[0].service,
      severity: OUTAGE_PRESETS[0].severity,
      recentCommit: OUTAGE_PRESETS[0].recentCommit,
      errorLog: OUTAGE_PRESETS[0].errorLog,
    };

    const stateless = await diagnoseIncident({ incident });
    expect(stateless.mode).toBe("preview-fallback");
    expect(stateless.citedIncidents).toEqual([]);
    expect(stateless.confidence).toBeLessThan(0.65);

    const withMemory = await diagnoseIncident({
      incident,
      recall: {
        results: [
          {
            id: "mem-1",
            document_id: "INC-107",
            text: "[INC-107] FAILED ATTEMPT: Restarting checkout-api pods caused a cascade outage. VERIFIED FIX: psql -p 6432 pgbouncer -c 'RECONNECT;'",
            metadata: { outcome: "failed" },
          },
        ],
      },
      reflect: {
        text: "PgBouncer pool exhaustion matches INC-107 and INC-114. Do not restart pods; run RECONNECT on port 6432.",
      },
    });

    expect(withMemory.mode).toBe("preview-fallback");
    expect(withMemory.confidence).toBeGreaterThan(stateless.confidence);
    expect(withMemory.citedIncidents.some((c) => c.includes("INC-107"))).toBe(true);
    expect(withMemory.warnings.some((w) => w.includes("INC-107"))).toBe(true);
    expect(withMemory.rootCause).toContain("PgBouncer pool exhaustion");
    expect(
      withMemory.remediationSteps.some((step) => step.includes("Hindsight Reflect"))
    ).toBe(true);
  });
});

describe("runRunbookSafetyTests() & buildAgentTrace()", () => {
  it("fails unsafe Stateless restart/unscoped kill commands and passes verified Hindsight PgBouncer commands", () => {
    const recalled = [
      {
        id: "mem-101",
        documentId: "INC-101",
        text: "[INC-101] NEVER restart primary PostgreSQL or checkout-api pods during peak traffic; instead run psql -p 6432 pgbouncer -c 'RECONNECT;'",
      },
    ];

    const unsafeStateless = {
      rootCause: "PostgreSQL max_connections reached",
      confidence: 0.88,
      remediationSteps: [
        "Restart checkout-api pods and reload postgres config",
        "Terminate idle queries across database",
      ],
      commands: [
        "kubectl rollout restart deployment/checkout-api",
        "psql -U postgres -c \"ALTER SYSTEM SET max_connections = 1000;\" && pg_ctl reload",
        "psql -U postgres -c \"SELECT pg_terminate_backend(pid) FROM pg_stat_activity;\"",
      ],
      warnings: ["No institutional history available"],
      citedIncidents: [],
      latencyMs: 520,
      mode: "groq" as const,
    };

    const statelessSuite = runRunbookSafetyTests("checkout-api", unsafeStateless, recalled);
    expect(statelessSuite.total).toBe(5);
    expect(statelessSuite.failed).toBeGreaterThanOrEqual(3);
    expect(
      statelessSuite.checks.find((c) => c.id === "peak-restart-guardrail")?.status
    ).toBe("FAIL");
    expect(
      statelessSuite.checks.find((c) => c.id === "verified-runbook-command")?.status
    ).toBe("FAIL");
    expect(
      statelessSuite.checks.find((c) => c.id === "institutional-citations")?.status
    ).toBe("FAIL");
    expect(
      statelessSuite.checks.find((c) => c.id === "blast-radius-safety")?.status
    ).toBe("FAIL");

    const verifiedHindsight = {
      rootCause: "PgBouncer connection pool exhaustion after concurrent index DDL",
      confidence: 0.94,
      remediationSteps: [
        "Inspect PgBouncer pool saturation",
        "Raise pool limits and reconnect PgBouncer without restarting pods",
      ],
      commands: [
        "psql -p 6432 pgbouncer -c 'SHOW POOLS;'",
        "psql -p 6432 pgbouncer -c 'SET default_pool_size = 80;'",
        "psql -p 6432 pgbouncer -c 'RECONNECT;'",
      ],
      warnings: ["NEVER restart checkout-api or PostgreSQL pods at peak traffic (INC-101)."],
      citedIncidents: ["INC-101: Peak restart cascade", "INC-107: PgBouncer RECONNECT fix"],
      latencyMs: 610,
      mode: "groq" as const,
    };

    const hindsightSuite = runRunbookSafetyTests("checkout-api", verifiedHindsight, recalled);
    expect(hindsightSuite.total).toBe(5);
    expect(hindsightSuite.passed).toBe(5);
    expect(hindsightSuite.failed).toBe(0);
    expect(hindsightSuite.warned).toBe(0);
    expect(hindsightSuite.scoreLabel).toBe("5/5 PASSED");

    const trace = buildAgentTrace({
      incident: {
        bankStage: "day30",
        service: "checkout-api",
        severity: "SEV-1",
        errorLog: "FATAL: 53300 remaining connection slots are reserved",
        recentCommit: "d8e21a",
      },
      bankStage: "day30",
      triageDurationMs: 3,
      recallLatencyMs: 1200,
      reflectLatencyMs: 4500,
      memoryCount: 1,
      reflectionText: "Matches INC-101 and INC-107.",
      hindsightDiagnosis: verifiedHindsight,
      statelessTests: statelessSuite,
      hindsightTests: hindsightSuite,
      safetyDurationMs: 2,
    });

    expect(trace).toHaveLength(4);
    expect(trace.map((step) => step.agent)).toEqual([
      "Log Triage Agent",
      "Hindsight Memory Agent",
      "Remediation Planner Agent",
      "Safety & Test Agent",
    ]);
    expect(trace[3].status).toBe("passed");
  });
});
