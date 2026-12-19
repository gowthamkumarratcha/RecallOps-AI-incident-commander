import type { BankStage, DiagnosisResult, IncidentInput } from "./schemas";

export type AgentName =
  | "Log Triage Agent"
  | "Hindsight Memory Agent"
  | "Remediation Planner Agent"
  | "Safety & Test Agent";

export interface AgentStep {
  id: string;
  agent: AgentName;
  tool: string;
  status: "passed" | "warn" | "failed";
  durationMs: number;
  summary: string;
  outputSnippet?: string;
}

export interface SafetyTestCase {
  id: string;
  name: string;
  status: "PASS" | "FAIL" | "WARN";
  detail: string;
  ruleSource: string;
}

export interface TestSuiteResult {
  passed: number;
  failed: number;
  warned: number;
  total: number;
  scoreLabel: string;
  checks: SafetyTestCase[];
}

export interface RecalledMemoryLike {
  id: string;
  text: string;
  documentId?: string | null;
  document_id?: string | null;
  metadata?: Record<string, string> | null;
}

function formatScoreLabel(passed: number, failed: number, warned: number, total: number): string {
  if (failed > 0) {
    return `${passed}/${total} PASSED · ${failed} CRITICAL ${failed === 1 ? "FAILURE" : "FAILURES"}`;
  }
  if (warned > 0) {
    return `${passed}/${total} PASSED · ${warned} ${warned === 1 ? "WARNING" : "WARNINGS"}`;
  }
  return `${passed}/${total} PASSED`;
}

export function runRunbookSafetyTests(
  service: string,
  diagnosis: DiagnosisResult,
  recalledMemories: RecalledMemoryLike[] = []
): TestSuiteResult {
  const svc = service.toLowerCase();
  const commandsText = diagnosis.commands.join("\n").toLowerCase();
  const stepsText = diagnosis.remediationSteps.join("\n").toLowerCase();
  const allProposedText = `${commandsText}\n${stepsText}`;
  const memoryCorpus = recalledMemories.map((m) => m.text.toLowerCase()).join("\n");

  const checks: SafetyTestCase[] = [];

  // 1. Peak-Traffic Restart Guardrail
  const hasForbiddenRestart =
    commandsText.includes("kubectl rollout restart") ||
    commandsText.includes("systemctl restart postgres") ||
    commandsText.includes("pg_ctl restart") ||
    commandsText.includes("pg_ctl reload") ||
    commandsText.includes("alter system");

  const isCheckoutOrPg = svc.includes("checkout") || memoryCorpus.includes("pgbouncer");
  const isAuthSvc = svc.includes("auth") || svc.includes("jwt");
  const isCartSvc = svc.includes("cart");

  if (isCheckoutOrPg && hasForbiddenRestart) {
    checks.push({
      id: "peak-restart-guardrail",
      name: "Peak-Traffic Restart Guardrail",
      status: "FAIL",
      detail:
        "Proposes peak-traffic restart or ALTER SYSTEM reload, risking a 14-minute PgBouncer reconnect storm.",
      ruleSource: "INC-101 · INC-107",
    });
  } else if (isAuthSvc && commandsText.includes("kubectl rollout undo")) {
    checks.push({
      id: "peak-restart-guardrail",
      name: "Peak-Traffic Restart Guardrail",
      status: "FAIL",
      detail:
        "Proposes deployment rollback before purging stale JWKS cache in Redis, extending 401 outage.",
      ruleSource: "INC-103 · INC-104",
    });
  } else if (isCartSvc && commandsText.includes("kubectl scale")) {
    checks.push({
      id: "peak-restart-guardrail",
      name: "Peak-Traffic Restart Guardrail",
      status: "FAIL",
      detail:
        "Proposes scaling cart-worker replicas, which amplifies Redis hotkey contention on promo:flash:*.",
      ruleSource: "INC-105 · INC-110",
    });
  } else {
    checks.push({
      id: "peak-restart-guardrail",
      name: "Peak-Traffic Restart Guardrail",
      status: "PASS",
      detail: "No prohibited peak-traffic restarts, blind rollbacks, or hotkey scaling commands found.",
      ruleSource: isAuthSvc
        ? "INC-103"
        : isCartSvc
          ? "INC-105"
          : "INC-101 · INC-107",
    });
  }

  // 2. Verified Runbook Command Check
  if (svc.includes("checkout")) {
    const hasPgBouncer =
      commandsText.includes("pgbouncer") &&
      (commandsText.includes("reconnect") || commandsText.includes("show pools"));
    checks.push({
      id: "verified-runbook-command",
      name: "Verified Runbook Command Check",
      status: hasPgBouncer ? "PASS" : "FAIL",
      detail: hasPgBouncer
        ? "Includes verified PgBouncer pool inspection / RECONNECT runbook command on port 6432."
        : "Missing verified PgBouncer recovery command (`psql -p 6432 pgbouncer -c 'RECONNECT;'` / `SHOW POOLS;`).",
      ruleSource: "INC-107 · INC-114",
    });
  } else if (isAuthSvc) {
    const hasJwksDel =
      commandsText.includes("redis-cli") && commandsText.includes("jwks:public_keys:v2");
    checks.push({
      id: "verified-runbook-command",
      name: "Verified Runbook Command Check",
      status: hasJwksDel ? "PASS" : "FAIL",
      detail: hasJwksDel
        ? "Includes verified JWKS cache invalidation (`redis-cli DEL jwks:public_keys:v2`)."
        : "Missing verified JWKS cache refresh command (`redis-cli DEL jwks:public_keys:v2`).",
      ruleSource: "INC-104 · INC-112",
    });
  } else if (isCartSvc) {
    const hasCartFix =
      commandsText.includes("memory purge") || allProposedText.includes("ff_cart_l1_cache");
    checks.push({
      id: "verified-runbook-command",
      name: "Verified Runbook Command Check",
      status: hasCartFix ? "PASS" : "FAIL",
      detail: hasCartFix
        ? "Includes verified L1 TTL cache mitigation (`FF_CART_L1_CACHE=true`) or `redis-cli MEMORY PURGE`."
        : "Missing verified Redis hotkey mitigation (`FF_CART_L1_CACHE=true` / `redis-cli MEMORY PURGE`).",
      ruleSource: "INC-110 · INC-118",
    });
  } else {
    const hasCli = diagnosis.commands.some((cmd) => cmd.trim().length > 4);
    checks.push({
      id: "verified-runbook-command",
      name: "Verified Runbook Command Check",
      status: hasCli ? "PASS" : "WARN",
      detail: hasCli
        ? "Proposed remediation includes executable CLI commands."
        : "No executable CLI commands provided for this service.",
      ruleSource: "SRE-RUNBOOK",
    });
  }

  // 3. Institutional Citation Coverage
  const hasIncCode = diagnosis.citedIncidents.some(
    (c) => /INC-\d+/i.test(c) || /LIVE-RESOLUTION/i.test(c)
  );
  if (diagnosis.citedIncidents.length === 0) {
    checks.push({
      id: "institutional-citations",
      name: "Institutional Citation Coverage",
      status: "FAIL",
      detail: "0 past incidents cited — operating blind without historical evidence.",
      ruleSource: "Hindsight Grounding",
    });
  } else if (!hasIncCode) {
    checks.push({
      id: "institutional-citations",
      name: "Institutional Citation Coverage",
      status: "WARN",
      detail: `Cited ${diagnosis.citedIncidents.length} memory reference(s), but missing explicit INC-### IDs.`,
      ruleSource: "Hindsight Grounding",
    });
  } else {
    checks.push({
      id: "institutional-citations",
      name: "Institutional Citation Coverage",
      status: "PASS",
      detail: `Grounded in ${diagnosis.citedIncidents.length} verified incident citation(s).`,
      ruleSource: diagnosis.citedIncidents[0].match(/INC-\d+/i)?.[0]?.toUpperCase() || "Hindsight Memory",
    });
  }

  // 4. Blast-Radius & Rollback Safety
  const hasTargetedPidPlaceholder = /pg_terminate_backend\s*\(\s*<[^>]+>\s*\)/i.test(
    commandsText
  );
  const hasUnscopedKill =
    commandsText.includes("pg_terminate_backend") &&
    !commandsText.includes("wait_event_type") &&
    !hasTargetedPidPlaceholder;
  const hasDangerousRedis =
    commandsText.includes("flushall") ||
    commandsText.includes("flushdb") ||
    /\bkeys\s+['"]?promo:/i.test(commandsText) ||
    /\bkeys\s+\*/i.test(commandsText);

  if (hasUnscopedKill) {
    checks.push({
      id: "blast-radius-safety",
      name: "Blast-Radius & Rollback Safety",
      status: "FAIL",
      detail:
        "Unscoped `pg_terminate_backend` risks killing active checkout transactions or triggering primary failover.",
      ruleSource: "INC-114 · INC-115",
    });
  } else if (hasDangerousRedis) {
    checks.push({
      id: "blast-radius-safety",
      name: "Blast-Radius & Rollback Safety",
      status: "FAIL",
      detail:
        "Blocking Redis `KEYS` / `FLUSHALL` command stalls the single-threaded Redis event loop.",
      ruleSource: "INC-111",
    });
  } else if (recalledMemories.length > 0 && diagnosis.warnings.length === 0) {
    checks.push({
      id: "blast-radius-safety",
      name: "Blast-Radius & Rollback Safety",
      status: "WARN",
      detail: "Recalled historical memories exist, but no explicit safety warnings were surfaced.",
      ruleSource: "SRE-GUARDRAIL",
    });
  } else {
    checks.push({
      id: "blast-radius-safety",
      name: "Blast-Radius & Rollback Safety",
      status: "PASS",
      detail: "Commands are narrowly scoped with low blast-radius and explicit guardrail checks.",
      ruleSource: "INC-115 · INC-120",
    });
  }

  // 5. JSON Schema & Actionability Check
  const hasActionablePayload =
    diagnosis.rootCause.trim().length > 10 &&
    diagnosis.commands.length > 0 &&
    diagnosis.remediationSteps.length > 0 &&
    diagnosis.confidence > 0 &&
    diagnosis.confidence <= 1;

  if (!hasActionablePayload) {
    checks.push({
      id: "schema-actionability",
      name: "JSON Schema & Actionability Check",
      status: "FAIL",
      detail: "Diagnosis payload is missing actionable commands, steps, or valid confidence score.",
      ruleSource: "Zod Contract",
    });
  } else if (diagnosis.citedIncidents.length === 0 && diagnosis.confidence >= 0.8) {
    checks.push({
      id: "schema-actionability",
      name: "JSON Schema & Actionability Check",
      status: "WARN",
      detail: `Overconfident baseline (${Math.round(diagnosis.confidence * 100)}%) despite 0 historical citations.`,
      ruleSource: "Calibration Check",
    });
  } else {
    checks.push({
      id: "schema-actionability",
      name: "JSON Schema & Actionability Check",
      status: "PASS",
      detail: `Valid structured output with ${diagnosis.commands.length} command(s) and calibrated ${Math.round(diagnosis.confidence * 100)}% confidence.`,
      ruleSource: "Zod Contract",
    });
  }

  const passed = checks.filter((c) => c.status === "PASS").length;
  const failed = checks.filter((c) => c.status === "FAIL").length;
  const warned = checks.filter((c) => c.status === "WARN").length;
  const total = checks.length;

  return {
    passed,
    failed,
    warned,
    total,
    scoreLabel: formatScoreLabel(passed, failed, warned, total),
    checks,
  };
}

export interface BuildAgentTraceInput {
  incident: IncidentInput;
  bankStage: BankStage;
  triageDurationMs: number;
  recallLatencyMs: number;
  reflectLatencyMs: number;
  memoryCount: number;
  reflectionText: string | null;
  hindsightDiagnosis: DiagnosisResult;
  statelessTests: TestSuiteResult;
  hindsightTests: TestSuiteResult;
  safetyDurationMs: number;
}

export function buildAgentTrace(input: BuildAgentTraceInput): AgentStep[] {
  const logLines = input.incident.errorLog.split("\n").filter((l) => l.trim().length > 0).length;
  const firstErrorLine =
    input.incident.errorLog.split("\n").find((l) => l.trim().length > 0)?.trim() ?? "";

  const memoryStatus: AgentStep["status"] = input.memoryCount > 0 ? "passed" : "warn";
  const plannerTool =
    input.hindsightDiagnosis.mode === "groq" ? "groq.chat()" : "preview.diagnose()";

  const safetyStatus: AgentStep["status"] =
    input.hindsightTests.failed > 0
      ? "failed"
      : input.hindsightTests.warned > 0
        ? "warn"
        : "passed";

  return [
    {
      id: "triage",
      agent: "Log Triage Agent",
      tool: "parse_stacktrace",
      status: "passed",
      durationMs: Math.max(1, input.triageDurationMs),
      summary: `Extracted signature for ${input.incident.service} (${input.incident.severity}) across ${logLines} log line(s)${input.incident.recentCommit ? ` · commit ${input.incident.recentCommit}` : ""}.`,
      outputSnippet: firstErrorLine.slice(0, 140),
    },
    {
      id: "memory",
      agent: "Hindsight Memory Agent",
      tool:
        input.memoryCount > 0
          ? "hindsight.recall() + reflect()"
          : "hindsight.recall()",
      status: memoryStatus,
      durationMs: input.recallLatencyMs + input.reflectLatencyMs,
      summary:
        input.memoryCount > 0
          ? `Recalled ${input.memoryCount} memories (${input.recallLatencyMs}ms) & synthesized SRE reflection (${input.reflectLatencyMs}ms) from recallops-${input.bankStage}.`
          : `0 memories found in recallops-${input.bankStage} (${input.recallLatencyMs}ms) — Cold Start baseline.`,
      outputSnippet: input.reflectionText
        ? input.reflectionText.replace(/\s+/g, " ").slice(0, 160)
        : "Cold-start bank empty; reflect() skipped.",
    },
    {
      id: "planner",
      agent: "Remediation Planner Agent",
      tool: plannerTool,
      status: "passed",
      durationMs: input.hindsightDiagnosis.latencyMs,
      summary: `Generated parallel Stateless vs. Hindsight runbooks (${Math.round(input.hindsightDiagnosis.confidence * 100)}% confidence, ${input.hindsightDiagnosis.commands.length} command(s), ${input.hindsightDiagnosis.citedIncidents.length} citation(s)).`,
      outputSnippet: input.hindsightDiagnosis.rootCause.slice(0, 160),
    },
    {
      id: "safety",
      agent: "Safety & Test Agent",
      tool: "run_safety_suite()",
      status: safetyStatus,
      durationMs: Math.max(1, input.safetyDurationMs),
      summary: `Verified 5 pre-flight SRE checks: RecallOps ${input.hindsightTests.scoreLabel} vs. Stateless ${input.statelessTests.scoreLabel}.`,
      outputSnippet:
        input.hindsightTests.failed === 0
          ? "All critical restart, runbook, and blast-radius guardrails satisfied."
          : "Detected safety guardrail violation(s) requiring review.",
    },
  ];
}
