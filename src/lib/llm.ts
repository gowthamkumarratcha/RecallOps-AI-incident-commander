import type { RecallResponse, ReflectResponse } from "@vectorize-io/hindsight-client";
import {
  DiagnosisPayloadSchema,
  DiagnosisResultSchema,
  type DiagnosisPayload,
  type DiagnosisResult,
  type IncidentInput,
  type LlmMode,
} from "./schemas";

const GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_PRIMARY_MODEL = "openai/gpt-oss-120b";
const DEFAULT_GROQ_FALLBACK_MODEL = "qwen/qwen3-32b";
const LLM_REQUEST_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 600;

export interface DiagnoseContext {
  incident: IncidentInput;
  recall?: RecallResponse | null;
  reflect?: ReflectResponse | null;
}

class RetryableLlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetryableLlmError";
  }
}

export function getGroqApiKey(): string {
  return process.env.GROQ_API_KEY?.trim() ?? "";
}

export function getLlmMode(): LlmMode {
  return getGroqApiKey().length > 0 ? "groq" : "preview-fallback";
}

export function getGroqModels(): { primary: string; fallback: string } {
  return {
    primary: process.env.GROQ_PRIMARY_MODEL?.trim() || DEFAULT_GROQ_PRIMARY_MODEL,
    fallback: process.env.GROQ_FALLBACK_MODEL?.trim() || DEFAULT_GROQ_FALLBACK_MODEL,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeJsonText(raw: string): string {
  // Strip optional reasoning blocks (e.g., <think>...</think> from Qwen3) and markdown fences
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    cleaned = fenceMatch[1].trim();
  }

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  return cleaned;
}

function normalizeDiagnosisPayload(raw: unknown): DiagnosisPayload {
  const obj = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  let confidence = typeof obj.confidence === "number" ? obj.confidence : Number(obj.confidence);
  if (Number.isFinite(confidence) && confidence > 1 && confidence <= 100) {
    confidence = confidence / 100;
  }
  if (!Number.isFinite(confidence)) {
    confidence = 0.5;
  }
  confidence = Math.max(0, Math.min(1, Number(confidence.toFixed(2))));

  const toStringList = (val: unknown): string[] => {
    if (!Array.isArray(val)) return [];
    return val
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter((item) => item.length > 0);
  };

  return DiagnosisPayloadSchema.parse({
    rootCause: typeof obj.rootCause === "string" ? obj.rootCause.trim() : "",
    confidence,
    remediationSteps: toStringList(obj.remediationSteps),
    commands: toStringList(obj.commands),
    warnings: toStringList(obj.warnings),
    citedIncidents: toStringList(obj.citedIncidents),
  });
}

function hasMemoryEvidence(ctx: DiagnoseContext): boolean {
  return (ctx.recall?.results?.length ?? 0) > 0 || Boolean(ctx.reflect?.text?.trim());
}

function formatMemoryContext(ctx: DiagnoseContext): string {
  const incidentLines = [
    "### Incident Details",
    `- Memory Stage: ${ctx.incident.bankStage}`,
    `- Service: ${ctx.incident.service}`,
    `- Severity: ${ctx.incident.severity}`,
    `- Recent Commit: ${ctx.incident.recentCommit || "none provided"}`,
    `- Error Log:\n${ctx.incident.errorLog}`,
  ];

  if (!hasMemoryEvidence(ctx)) {
    return [
      ...incidentLines,
      "",
      "### Historical Memory",
      "No historical incident memory is available (stateless or cold-start Day 1 baseline). Diagnose strictly from the incident details above and keep citedIncidents empty.",
    ].join("\n");
  }

  const recallResults = ctx.recall?.results ?? [];
  const recallSection =
    recallResults.length > 0
      ? recallResults
          .slice(0, 10)
          .map((item, idx) => {
            const meta = item.metadata ? ` metadata=${JSON.stringify(item.metadata)}` : "";
            const ctxLabel = item.context ? ` context=${item.context}` : "";
            const docLabel = item.document_id ? ` doc=${item.document_id}` : "";
            return `[${idx + 1}] id=${item.id}${docLabel}${ctxLabel}${meta}\n${item.text}`;
          })
          .join("\n\n")
      : "No matching historical incidents recalled from this memory bank.";

  const reflectSection = ctx.reflect?.text?.trim()
    ? ctx.reflect.text.trim()
    : "No synthesized reflection available.";

  return [
    ...incidentLines,
    "",
    "### Hindsight Recall (Historical Facts & Episodes)",
    recallSection,
    "",
    "### Hindsight Reflect (Synthesized Incident Intelligence)",
    reflectSection,
  ].join("\n");
}

async function callGroqChatCompletion(
  apiKey: string,
  model: string,
  ctx: DiagnoseContext
): Promise<DiagnosisPayload> {
  const withMemory = hasMemoryEvidence(ctx);

  const systemPrompt = [
    "You are RecallOps, a senior SRE & Incident Response Commander.",
    withMemory
      ? "Diagnose the incident using the error log, recent commit, Hindsight recall facts, and Hindsight reflect synthesis."
      : "You are running in stateless baseline mode with NO organizational memory. Diagnose solely from the error log and commit.",
    "Respond ONLY with a single valid JSON object matching this exact schema:",
    "{",
    '  "rootCause": "concise technical root cause string",',
    '  "confidence": 0.0 to 1.0 number,',
    '  "remediationSteps": ["ordered actionable step 1", "step 2"],',
    '  "commands": ["exact CLI / kubectl / git / psql / redis-cli / curl command 1"],',
    '  "warnings": ["explicit warning about failed past fixes, blast radius, or missing memory"],',
    '  "citedIncidents": ["exact incident ID + concise takeaway, e.g. INC-104: ..."]',
    "}",
    withMemory
      ? [
          "STRICT MEMORY RULES:",
          "- Cite exact past incident IDs (such as INC-101, INC-104, INC-112, etc.) found in Hindsight recall/reflect inside citedIncidents.",
          "- Surface every previously FAILED fix, prohibited action, or SRE safety guardrail from memory prominently in warnings.",
          "- Output the exact verified runbook commands from Hindsight memory in commands and remediationSteps.",
        ].join("\n")
      : "Because no historical memory is available, set citedIncidents to [] and note in warnings that no organizational incident history was available.",
    "Do not wrap the JSON in markdown or include extra commentary.",
  ].join("\n");

  const response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: formatMemoryContext(ctx) },
      ],
    }),
    signal: AbortSignal.timeout(LLM_REQUEST_TIMEOUT_MS),
  });

  if (response.status === 429 || response.status >= 500) {
    const bodyText = await response.text().catch(() => "");
    throw new RetryableLlmError(
      `Groq API HTTP ${response.status} on ${model}: ${bodyText.slice(0, 240)}`
    );
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`Groq API HTTP ${response.status} on ${model}: ${bodyText.slice(0, 240)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const content = data.choices?.[0]?.message?.content;

  if (!content || typeof content !== "string") {
    throw new RetryableLlmError(`Groq model ${model} returned empty completion content`);
  }

  try {
    const parsed = JSON.parse(sanitizeJsonText(content));
    return normalizeDiagnosisPayload(parsed);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new RetryableLlmError(`Invalid JSON diagnosis from ${model}: ${message}`);
  }
}

function buildPreviewDiagnosis(ctx: DiagnoseContext): DiagnosisPayload {
  const { incident, recall, reflect } = ctx;
  const recallResults = recall?.results ?? [];
  const reflectText = reflect?.text?.trim() ?? "";
  const lowerLog = incident.errorLog.toLowerCase();

  const citedIncidents = recallResults.slice(0, 4).map((item) => {
    const incMatch = item.text.match(/INC-\d+/i);
    const label = incMatch?.[0]?.toUpperCase() || item.document_id || item.id.slice(0, 8);
    const snippet = item.text.replace(/\s+/g, " ").trim().slice(0, 140);
    return `${label}: ${snippet}${item.text.length > 140 ? "..." : ""}`;
  });

  const warnings: string[] = [];
  for (const item of recallResults) {
    const textLower = item.text.toLowerCase();
    const outcome = item.metadata?.outcome?.toLowerCase();
    if (
      outcome === "failed" ||
      textLower.includes("failed") ||
      textLower.includes("never ") ||
      textLower.includes("do not") ||
      textLower.includes("avoid") ||
      textLower.includes("cascade")
    ) {
      const snippet = item.text.replace(/\s+/g, " ").trim().slice(0, 150);
      warnings.push(`Prior memory warning: ${snippet}${item.text.length > 150 ? "..." : ""}`);
    }
  }

  if (recallResults.length === 0) {
    warnings.push(
      `No matching prior incidents in memory (${incident.bankStage}) — diagnosis uses stateless baseline heuristics.`
    );
  }

  const safeService = incident.service.replace(/[^a-zA-Z0-9._-]/g, "-");
  let patternRootCause = `Runtime degradation detected in ${incident.service} (${incident.severity}).`;
  let steps: string[] = [
    `Inspect live pod logs and recent events for ${incident.service}.`,
    `Verify health checks, resource saturation, and downstream dependency latency.`,
    incident.recentCommit
      ? `Audit commit ${incident.recentCommit} for configuration or dependency regressions.`
      : `Review the most recent deployment diff for ${incident.service}.`,
  ];
  let commands: string[] = [
    `kubectl logs -l app=${safeService} --tail=200 --since=15m`,
    `kubectl rollout status deployment/${safeService}`,
  ];

  if (lowerLog.includes("oom") || lowerLog.includes("maxmemory") || lowerLog.includes("memory")) {
    patternRootCause = `Memory pressure / OOM exhaustion in ${incident.service} causing failures.`;
    steps = [
      `Inspect memory limits and hot keys or heap growth on ${incident.service}.`,
      `Mitigate memory pressure before scaling worker replicas.`,
    ];
    commands = [
      `kubectl top pods -l app=${safeService}`,
      `redis-cli MEMORY PURGE`,
    ];
  } else if (
    lowerLog.includes("53300") ||
    lowerLog.includes("pgbouncer") ||
    lowerLog.includes("pool") ||
    lowerLog.includes("connection slots")
  ) {
    patternRootCause = `PgBouncer / database connection pool exhaustion impacting ${incident.service}.`;
    steps = [
      `Inspect PgBouncer pool saturation and active client connections.`,
      `Reconnect PgBouncer pools and check recent migrations holding locks.`,
    ];
    commands = [
      `psql -p 6432 pgbouncer -c 'SHOW POOLS;'`,
      `psql -p 6432 pgbouncer -c 'RECONNECT;'`,
    ];
  } else if (lowerLog.includes("jwks") || lowerLog.includes("invalid signature")) {
    patternRootCause = `JWKS public key cache mismatch causing 401 token validation failures in ${incident.service}.`;
    steps = [
      `Compare active signing kid against cached JWKS keys.`,
      `Invalidate the stale JWKS cache entry instead of rolling back immediately.`,
    ];
    commands = [`redis-cli DEL jwks:public_keys:v2`];
  }

  if (reflectText.length > 0) {
    const firstSentence = reflectText.split(/(?<=[.!?])\s+/)[0]?.trim();
    if (firstSentence) {
      patternRootCause = `${firstSentence} (Hindsight memory synthesis for ${incident.service})`;
    }
    steps.unshift(
      `Apply Hindsight Reflect guidance: ${reflectText.replace(/\s+/g, " ").slice(0, 220)}${
        reflectText.length > 220 ? "..." : ""
      }`
    );
  } else if (recallResults.length > 0) {
    const topFact = recallResults[0].text.replace(/\s+/g, " ").trim();
    steps.unshift(
      `Cross-check top recalled incident: ${topFact.slice(0, 200)}${
        topFact.length > 200 ? "..." : ""
      }`
    );
  }

  const baseConfidence =
    reflectText.length > 0 && recallResults.length > 0
      ? 0.86
      : recallResults.length > 0
        ? 0.75
        : 0.54;

  return DiagnosisPayloadSchema.parse({
    rootCause: patternRootCause,
    confidence: baseConfidence,
    remediationSteps: steps,
    commands,
    warnings:
      warnings.length > 0
        ? warnings
        : ["Preview mode active: set GROQ_API_KEY for full LLM reasoning."],
    citedIncidents,
  });
}

export async function diagnoseIncident(ctx: DiagnoseContext): Promise<DiagnosisResult> {
  const startedAt = Date.now();
  const apiKey = getGroqApiKey();

  if (!apiKey) {
    const preview = buildPreviewDiagnosis(ctx);
    return DiagnosisResultSchema.parse({
      ...preview,
      latencyMs: Date.now() - startedAt,
      mode: "preview-fallback",
    });
  }

  const { primary, fallback } = getGroqModels();
  let lastError: unknown;

  // Attempt 1: primary model; Attempt 2: retry primary once on rate-limit/parse error; Attempt 3: fallback model
  const attempts = [primary, primary, fallback];

  for (let idx = 0; idx < attempts.length; idx++) {
    const model = attempts[idx];
    try {
      const payload = await callGroqChatCompletion(apiKey, model, ctx);
      return DiagnosisResultSchema.parse({
        ...payload,
        latencyMs: Date.now() - startedAt,
        mode: "groq",
      });
    } catch (error) {
      lastError = error;
      const isRetryable = error instanceof RetryableLlmError;
      if (!isRetryable && idx === 0) {
        if (fallback !== primary) {
          try {
            const payload = await callGroqChatCompletion(apiKey, fallback, ctx);
            return DiagnosisResultSchema.parse({
              ...payload,
              latencyMs: Date.now() - startedAt,
              mode: "groq",
            });
          } catch (fallbackErr) {
            lastError = fallbackErr;
          }
        }
        break;
      }
      if (idx < attempts.length - 1) {
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(
    `Groq diagnosis failed across primary (${primary}) and fallback (${fallback}): ${message}`
  );
}
