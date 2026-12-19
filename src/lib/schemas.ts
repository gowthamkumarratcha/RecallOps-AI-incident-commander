import { z } from "zod";

export const BankStageSchema = z.enum(["day1", "day14", "day30"]);
export type BankStage = z.infer<typeof BankStageSchema>;

export const IncidentInputSchema = z.object({
  bankStage: BankStageSchema,
  service: z.string().trim().min(1, "Service name is required"),
  severity: z.string().trim().min(1, "Severity is required"),
  errorLog: z.string().trim().min(1, "Error log is required"),
  recentCommit: z.string().trim().optional(),
});
export type IncidentInput = z.infer<typeof IncidentInputSchema>;

export const LlmModeSchema = z.enum(["groq", "preview-fallback"]);
export type LlmMode = z.infer<typeof LlmModeSchema>;

export const DiagnosisPayloadSchema = z.object({
  rootCause: z.string().trim().min(1),
  confidence: z.number().min(0).max(1),
  remediationSteps: z.array(z.string().trim().min(1)),
  commands: z.array(z.string().trim().min(1)),
  warnings: z.array(z.string().trim().min(1)),
  citedIncidents: z.array(z.string().trim().min(1)),
});
export type DiagnosisPayload = z.infer<typeof DiagnosisPayloadSchema>;

export const DiagnosisResultSchema = DiagnosisPayloadSchema.extend({
  latencyMs: z.number().nonnegative(),
  mode: LlmModeSchema,
});
export type DiagnosisResult = z.infer<typeof DiagnosisResultSchema>;

export const ResolutionOutcomeSchema = z.enum(["worked", "failed"]);
export type ResolutionOutcome = z.infer<typeof ResolutionOutcomeSchema>;

export const ResolutionInputSchema = z.object({
  bankStage: BankStageSchema,
  service: z.string().trim().min(1, "Service name is required"),
  errorSummary: z.string().trim().min(1, "Error summary is required"),
  suggestedFix: z.string().trim().min(1, "Suggested fix is required"),
  outcome: ResolutionOutcomeSchema,
  actualFix: z.string().trim().min(1, "Actual fix is required"),
  engineerNote: z.string().trim().min(1, "Engineer note is required"),
});
export type ResolutionInput = z.infer<typeof ResolutionInputSchema>;
