"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import type { AgentStep, SafetyTestCase, TestSuiteResult } from "@/lib/agent-runner";
import type { BankStage } from "@/lib/schemas";
import type { AnalyzeResponse } from "@/lib/types";

interface AgentExecutionConsoleProps {
  activeStage: BankStage;
  isAnalyzing: boolean;
  analysis: AnalyzeResponse | null;
}

interface LiveBlueprintStep {
  id: string;
  agent: AgentStep["agent"];
  tool: string;
  activeThresholdMs: number;
  doneThresholdMs: number;
  runningSummary: string;
}

const LIVE_PIPELINE: LiveBlueprintStep[] = [
  {
    id: "triage",
    agent: "Log Triage Agent",
    tool: "parse_stacktrace",
    activeThresholdMs: 0,
    doneThresholdMs: 450,
    runningSummary: "Parsing service metadata, commit SHA, and stack trace tokens...",
  },
  {
    id: "memory",
    agent: "Hindsight Memory Agent",
    tool: "hindsight.recall() + reflect()",
    activeThresholdMs: 450,
    doneThresholdMs: 5500,
    runningSummary: "Querying TEMPR recall & synthesizing historical guardrails...",
  },
  {
    id: "planner",
    agent: "Remediation Planner Agent",
    tool: "groq.chat()",
    activeThresholdMs: 5500,
    doneThresholdMs: 9000,
    runningSummary: "Planning Stateless baseline vs. Memory-grounded runbook in parallel...",
  },
  {
    id: "safety",
    agent: "Safety & Test Agent",
    tool: "run_safety_suite()",
    activeThresholdMs: 9000,
    doneThresholdMs: 999999,
    runningSummary: "Running 5 automated SRE blast-radius & guardrail safety assertions...",
  },
];

function SuiteBadge({ suite, variant }: { suite: TestSuiteResult; variant: "stateless" | "hindsight" }) {
  if (suite.failed > 0) {
    return (
      <span className="rounded-full border border-rose-500/50 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-300">
        {variant === "stateless" ? "Stateless: " : "RecallOps: "}
        {suite.scoreLabel}
      </span>
    );
  }
  if (suite.warned > 0) {
    return (
      <span className="rounded-full border border-amber-500/50 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
        {variant === "stateless" ? "Stateless: " : "RecallOps: "}
        {suite.scoreLabel}
      </span>
    );
  }
  return (
    <span className="rounded-full border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
      {variant === "stateless" ? "Stateless: " : "RecallOps: "}
      {suite.scoreLabel}
    </span>
  );
}

function TestCaseRow({ check }: { check: SafetyTestCase }) {
  const statusStyles =
    check.status === "PASS"
      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
      : check.status === "FAIL"
        ? "border-rose-500/45 bg-rose-500/20 text-rose-300"
        : "border-amber-500/40 bg-amber-500/15 text-amber-300";

  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-800/90 bg-[#080D16] px-3 py-2">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${statusStyles}`}
          >
            {check.status === "PASS" && <CheckCircle2 className="h-3 w-3" />}
            {check.status === "FAIL" && <XCircle className="h-3 w-3" />}
            {check.status === "WARN" && <AlertTriangle className="h-3 w-3" />}
            {check.status}
          </span>
          <span className="text-xs font-medium text-slate-200">{check.name}</span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-400">{check.detail}</p>
      </div>

      <span className="shrink-0 rounded border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
        {check.ruleSource}
      </span>
    </div>
  );
}

export function AgentExecutionConsole({
  activeStage,
  isAnalyzing,
  analysis,
}: AgentExecutionConsoleProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (!isAnalyzing) {
      return;
    }

    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - startedAt);
    }, 100);

    return () => clearInterval(timer);
  }, [isAnalyzing]);

  if (!isAnalyzing && !analysis) {
    return null;
  }

  return (
    <section
      aria-label="Multi-Agent Execution Console and Safety Test Runner"
      className="space-y-4 rounded-2xl border border-slate-800/90 bg-[#0D1320]/95 p-5 shadow-xl"
    >
      {/* Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-300">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Multi-Agent Execution Console & Safety Suite
            </h2>
            <p className="text-xs text-slate-400">
              4 specialist SRE agents executing on{" "}
              <span className="font-mono text-cyan-300">recallops-{activeStage}</span>
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 font-mono text-[11px] text-slate-300">
          <Cpu className="h-3.5 w-3.5 text-emerald-400" />
          {isAnalyzing
            ? `Pipeline Active · ${(elapsedMs / 1000).toFixed(1)}s`
            : `Completed · ${analysis?.agentTrace.reduce((acc, s) => acc + s.durationMs, 0) ?? 0}ms total trace`}
        </span>
      </div>

      {/* Live Multi-Agent Execution Feed */}
      <div className="rounded-xl border border-slate-800 bg-[#060A12] p-3.5 font-mono">
        <div className="mb-2.5 flex items-center justify-between text-[11px] text-slate-500">
          <span>SRE-AGENT-RUNTIME // PIPELINE TRACE</span>
          <span>{isAnalyzing ? "STREAMING LIVE" : "LOCKED TRACE"}</span>
        </div>

        {isAnalyzing ? (
          <div className="space-y-2">
            {LIVE_PIPELINE.map((step) => {
              const isDone = elapsedMs >= step.doneThresholdMs;
              const isRunning =
                elapsedMs >= step.activeThresholdMs && elapsedMs < step.doneThresholdMs;

              return (
                <div
                  key={step.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    isRunning
                      ? "border-cyan-500/45 bg-cyan-950/25 text-cyan-100"
                      : isDone
                        ? "border-emerald-500/30 bg-emerald-950/15 text-emerald-100"
                        : "border-slate-800/80 bg-slate-900/40 text-slate-500"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {isRunning ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-cyan-400" />
                    ) : isDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-700" />
                    )}
                    <span className="font-semibold">{step.agent}</span>
                    <span className="rounded border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[10px] text-cyan-300">
                      {step.tool}
                    </span>
                    <span className="truncate text-[11px] opacity-85">
                      {isDone ? "Stage completed" : step.runningSummary}
                    </span>
                  </div>

                  <span className="text-[11px] text-slate-400">
                    {isRunning
                      ? `${Math.max(0, elapsedMs - step.activeThresholdMs)}ms`
                      : isDone
                        ? "done"
                        : "queued"}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {analysis?.agentTrace.map((step) => {
              const borderStyle =
                step.status === "passed"
                  ? "border-emerald-500/25 bg-[#0A111D]"
                  : step.status === "warn"
                    ? "border-amber-500/35 bg-amber-950/10"
                    : "border-rose-500/40 bg-rose-950/15";

              return (
                <div
                  key={step.id}
                  className={`rounded-lg border px-3 py-2.5 text-xs ${borderStyle}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {step.status === "passed" && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      )}
                      {step.status === "warn" && (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      )}
                      {step.status === "failed" && (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                      )}
                      <span className="font-semibold text-slate-100">{step.agent}</span>
                      <span className="rounded border border-slate-700/80 bg-slate-900 px-1.5 py-0.5 text-[10px] text-cyan-300">
                        {step.tool}
                      </span>
                    </div>

                    <span className="rounded bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300">
                      {step.durationMs}ms
                    </span>
                  </div>

                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                    {step.summary}
                  </p>
                  {step.outputSnippet && (
                    <p className="mt-1 truncate text-[10px] text-slate-500">
                      &gt; {step.outputSnippet}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom: Automated Runbook Safety Test Comparison */}
      {!isAnalyzing && analysis?.tests && (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300">
                Automated Runbook Safety Test Runner (5 Pre-Flight Checks)
              </h3>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Stateless Test Suite */}
            <div className="rounded-xl border border-rose-500/25 bg-[#101624] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  <span className="text-xs font-semibold text-slate-200">
                    Stateless Baseline Safety Suite
                  </span>
                </div>
                <SuiteBadge suite={analysis.tests.stateless} variant="stateless" />
              </div>

              <div className="mt-3 space-y-2">
                {analysis.tests.stateless.checks.map((check) => (
                  <TestCaseRow key={check.id} check={check} />
                ))}
              </div>
            </div>

            {/* RecallOps Hindsight Test Suite */}
            <div className="rounded-xl border border-emerald-500/35 bg-[#0F1926] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/20 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-semibold text-white">
                    RecallOps Hindsight Safety Suite
                  </span>
                </div>
                <SuiteBadge suite={analysis.tests.hindsight} variant="hindsight" />
              </div>

              <div className="mt-3 space-y-2">
                {analysis.tests.hindsight.checks.map((check) => (
                  <TestCaseRow key={check.id} check={check} />
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
