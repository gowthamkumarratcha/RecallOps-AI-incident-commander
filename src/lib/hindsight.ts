import {
  HindsightClient,
  HindsightError,
  type BankProfileResponse,
  type Budget,
  type ListMemoryUnitsResponse,
  type MemoryItemInput,
  type RecallResponse,
  type ReflectResponse,
  type RetainResponse,
  type VersionResponse,
} from "@vectorize-io/hindsight-client";
import type { BankStage } from "./schemas";

const DEFAULT_HINDSIGHT_API_URL = "https://api.hindsight.vectorize.io";
const HEALTH_PROBE_TIMEOUT_MS = 8_000;
const DEFAULT_SRE_REFLECT_CONTEXT =
  "You are an SRE Incident Commander triaging a live production outage. Prioritize verified runbooks, exact commands, incident IDs (e.g., INC-###), and explicit warnings about past failed fixes or cascade risks.";

const BANK_IDS: Record<BankStage, string> = {
  day1: "recallops-day1",
  day14: "recallops-day14",
  day30: "recallops-day30",
};

const BANK_CONFIGS: Record<
  BankStage,
  { name: string; retainMission: string; reflectMission: string }
> = {
  day1: {
    name: "RecallOps Day 1 — Cold Start SRE Bank",
    retainMission:
      "You are an SRE Incident Commander memory extractor. Capture exact incident IDs, affected services, error signatures, commit SHAs, failed fix warnings, and verified remediation commands.",
    reflectMission:
      "You are an SRE Incident Commander. Base diagnoses strictly on verified incident records and runbooks; never fabricate past incidents when memory is empty.",
  },
  day14: {
    name: "RecallOps Day 14 — Maturing SRE Bank",
    retainMission:
      "You are an SRE Incident Commander memory extractor. Extract incident IDs, root causes, service dependencies, failed attempts to avoid, and exact working remediation commands.",
    reflectMission:
      "You are an SRE Incident Commander. Correlate recent production incidents, cite exact incident IDs, warn against failed fixes, and surface verified runbook commands.",
  },
  day30: {
    name: "RecallOps Day 30 — Mature SRE Incident Commander Bank",
    retainMission:
      "You are an SRE Incident Commander memory extractor. Preserve incident IDs, cross-service failure chains, migration/commit regressions, verified CLI runbooks, and strict safety guardrails.",
    reflectMission:
      "You are a senior SRE Incident Commander. Synthesize recurring multi-week outage patterns, cite exact incident IDs, enforce safety guardrails against failed fixes, and output exact verified commands.",
  },
};

export interface HindsightHealthStatus {
  connected: boolean;
  url: string;
  apiVersion?: string;
  error?: string;
}

interface GlobalHindsightCache {
  __recallOpsHindsight?: {
    client: HindsightClient;
    baseUrl: string;
    apiKey: string;
  };
}

export function getHindsightApiUrl(): string {
  const configured = process.env.HINDSIGHT_API_URL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_HINDSIGHT_API_URL;
}

function getHindsightApiKey(): string {
  return process.env.HINDSIGHT_API_KEY?.trim() ?? "";
}

export function getHindsightClient(): HindsightClient {
  const baseUrl = getHindsightApiUrl();
  const apiKey = getHindsightApiKey();
  const globalCache = globalThis as GlobalHindsightCache;

  if (
    globalCache.__recallOpsHindsight &&
    globalCache.__recallOpsHindsight.baseUrl === baseUrl &&
    globalCache.__recallOpsHindsight.apiKey === apiKey
  ) {
    return globalCache.__recallOpsHindsight.client;
  }

  const client = new HindsightClient({
    baseUrl,
    ...(apiKey ? { apiKey } : {}),
    userAgent: "recallops/0.1.0",
  });

  globalCache.__recallOpsHindsight = { client, baseUrl, apiKey };
  return client;
}

export const hindsightClient = getHindsightClient();

export function getBankId(stage: BankStage): string {
  return BANK_IDS[stage];
}

function formatHindsightError(operation: string, error: unknown): Error {
  if (error instanceof HindsightError) {
    const status = error.statusCode ? ` (HTTP ${error.statusCode})` : "";
    return new Error(`Hindsight ${operation} failed${status}: ${error.message}`);
  }
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return new Error(`Hindsight ${operation} timed out`);
    }
    return new Error(`Hindsight ${operation} failed: ${error.message}`);
  }
  return new Error(`Hindsight ${operation} failed: ${String(error)}`);
}

export async function checkHindsightHealth(): Promise<HindsightHealthStatus> {
  const url = getHindsightApiUrl();
  const apiKey = getHindsightApiKey();

  if (!apiKey) {
    return {
      connected: false,
      url,
      error: "HINDSIGHT_API_KEY is not configured",
    };
  }

  try {
    const client = getHindsightClient();
    const version: VersionResponse = await client.getVersion({
      signal: AbortSignal.timeout(HEALTH_PROBE_TIMEOUT_MS),
    });

    return {
      connected: true,
      url,
      apiVersion: version.api_version,
    };
  } catch (error) {
    return {
      connected: false,
      url,
      error: formatHindsightError("health check", error).message,
    };
  }
}

export async function ensureBank(stage: BankStage): Promise<BankProfileResponse> {
  const bankId = getBankId(stage);
  const config = BANK_CONFIGS[stage];

  try {
    const client = getHindsightClient();
    return await client.createBank(bankId, {
      name: config.name,
      retainMission: config.retainMission,
      reflectMission: config.reflectMission,
      dispositionSkepticism: 4,
      dispositionLiteralism: 4,
      dispositionEmpathy: 2,
      enableObservations: true,
      enableTextSearch: true,
      enableTemporalRetrieval: true,
      enableGraphRetrieval: true,
      enableReranking: true,
    });
  } catch (error) {
    throw formatHindsightError(`ensureBank(${bankId})`, error);
  }
}

export async function resetDay1Bank(): Promise<BankProfileResponse> {
  const bankId = getBankId("day1");
  const client = getHindsightClient();

  try {
    await client.deleteBank(bankId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("404") && !message.toLowerCase().includes("not found")) {
      throw formatHindsightError(`resetDay1Bank(${bankId})`, error);
    }
  }

  return ensureBank("day1");
}

export interface RetainIncidentOptions {
  context?: string;
  documentId?: string;
  tags?: string[];
  timestamp?: Date | string;
  async?: boolean;
}

export async function retainIncident(
  stage: BankStage,
  content: string,
  metadata?: Record<string, string>,
  options?: RetainIncidentOptions
): Promise<RetainResponse> {
  const bankId = getBankId(stage);

  try {
    const client = getHindsightClient();
    return await client.retain(bankId, content, {
      metadata,
      context: options?.context,
      documentId: options?.documentId,
      tags: options?.tags,
      timestamp: options?.timestamp,
      async: options?.async ?? false,
    });
  } catch (error) {
    throw formatHindsightError(`retainIncident(${bankId})`, error);
  }
}

export interface RetainIncidentBatchOptions {
  documentId?: string;
  documentTags?: string[];
  async?: boolean;
}

export async function retainIncidentBatch(
  stage: BankStage,
  items: MemoryItemInput[],
  options?: RetainIncidentBatchOptions
): Promise<RetainResponse> {
  const bankId = getBankId(stage);
  const client = getHindsightClient();
  const useAsync = options?.async ?? false;

  try {
    return await client.retainBatch(bankId, items, {
      documentId: options?.documentId,
      documentTags: options?.documentTags,
      async: useAsync,
    });
  } catch (batchError) {
    // Fallback to sequential retain if batch endpoint rejects or partially fails
    try {
      let lastResponse: RetainResponse | null = null;
      let totalCount = 0;

      for (const item of items) {
        const res = await client.retain(bankId, item.content, {
          timestamp: item.timestamp,
          context: item.context,
          metadata: item.metadata,
          documentId: item.document_id ?? options?.documentId,
          tags: item.tags ?? options?.documentTags,
          async: useAsync,
        });
        lastResponse = res;
        totalCount += res.items_count ?? 1;
      }

      return (
        lastResponse ?? {
          success: true,
          bank_id: bankId,
          items_count: totalCount,
          async: useAsync,
        }
      );
    } catch (fallbackError) {
      throw formatHindsightError(
        `retainIncidentBatch(${bankId})`,
        fallbackError ?? batchError
      );
    }
  }
}

export async function listBankMemories(
  stage: BankStage,
  limit = 50
): Promise<ListMemoryUnitsResponse> {
  const bankId = getBankId(stage);

  try {
    const client = getHindsightClient();
    return await client.listMemories(bankId, {
      limit,
      offset: 0,
    });
  } catch (error) {
    throw formatHindsightError(`listBankMemories(${bankId})`, error);
  }
}

export interface RecallIncidentsOptions {
  budget?: Budget;
  maxTokens?: number;
  includeEntities?: boolean;
  tags?: string[];
  tagsMatch?: "any" | "all" | "any_strict" | "all_strict" | "exact";
}

export async function recallIncidents(
  stage: BankStage,
  query: string,
  options?: RecallIncidentsOptions
): Promise<RecallResponse> {
  const bankId = getBankId(stage);

  try {
    const client = getHindsightClient();
    return await client.recall(bankId, query, {
      budget: options?.budget ?? "mid",
      maxTokens: options?.maxTokens ?? 4096,
      includeEntities: options?.includeEntities ?? true,
      tags: options?.tags,
      tagsMatch: options?.tagsMatch,
    });
  } catch (error) {
    throw formatHindsightError(`recallIncidents(${bankId})`, error);
  }
}

export interface ReflectOnIncidentsOptions {
  budget?: Budget;
  context?: string;
  includeFacts?: boolean;
  tags?: string[];
  tagsMatch?: "any" | "all" | "any_strict" | "all_strict" | "exact";
}

export async function reflectOnIncidents(
  stage: BankStage,
  query: string,
  options?: ReflectOnIncidentsOptions
): Promise<ReflectResponse> {
  const bankId = getBankId(stage);

  try {
    const client = getHindsightClient();
    return await client.reflect(bankId, query, {
      budget: options?.budget ?? "low",
      context: options?.context ?? DEFAULT_SRE_REFLECT_CONTEXT,
      includeFacts: options?.includeFacts ?? true,
      tags: options?.tags,
      tagsMatch: options?.tagsMatch,
    });
  } catch (error) {
    throw formatHindsightError(`reflectOnIncidents(${bankId})`, error);
  }
}
