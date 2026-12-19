import type { AgentStep, TestSuiteResult } from "./agent-runner";
import type { BankStage, DiagnosisResult, LlmMode, ResolutionOutcome } from "./schemas";

export interface HealthResponse {
  status: string;
  hindsightConnected: boolean;
  hindsightUrl: string;
  llmMode: LlmMode;
  error?: string;
}

export interface SeedResponse {
  status: string;
  banks: Record<BankStage, { count: number }>;
  error?: string;
}

export interface RecalledMemoryItem {
  id: string;
  text: string;
  type: string | null;
  context: string | null;
  documentId: string | null;
  metadata: Record<string, string> | null;
  tags: string[] | null;
  occurredStart: string | null;
  score: number | null;
}

export interface MemoryTrace {
  bankId: string;
  stage: BankStage;
  memoryCount: number;
  recalledMemories: RecalledMemoryItem[];
  reflectionText: string | null;
  recallLatencyMs: number;
  reflectLatencyMs: number;
}

export interface AnalyzeResponse {
  stateless: DiagnosisResult;
  hindsight: DiagnosisResult;
  memoryTrace: MemoryTrace;
  agentTrace: AgentStep[];
  tests: {
    stateless: TestSuiteResult;
    hindsight: TestSuiteResult;
  };
}

export interface ResolveResponse {
  status: string;
  bankId: string;
  retainedText: string;
  outcome: ResolutionOutcome;
  error?: string;
}

export interface BankMemoryItem {
  id: string;
  text?: string;
  context?: string;
  date?: string;
  fact_type?: string | null;
  type?: string | null;
  document_id?: string | null;
  mentioned_at?: string | null;
  occurred_start?: string | null;
  entities?: string[] | string | null;
  tags?: string[] | null;
  metadata?: Record<string, unknown> | null;
}

export interface MemoryListResponse {
  bankId: string;
  stage: BankStage;
  total: number;
  memories: BankMemoryItem[];
  reflection?: string;
  error?: string;
}
