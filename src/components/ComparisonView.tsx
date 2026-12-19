"use client";

import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bot,
  BrainCircuit,
  Check,
  Clock,
  Copy,
  FileWarning,
  ShieldAlert,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { AnalyzeResponse } from "@/lib/types";

interface ComparisonViewProps {
  result: AnalyzeResponse;
}

function CommandRow({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#070B12] px-3 py-2">
      <code className="overflow-x-auto whitespace-nowrap font-mono text-xs text-emerald-300">
        {command}
      </code>
      <button
        type="button"
        onClick={handleCopy}
        title="Copy command"
        className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-700/80 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300 transition-colors hover:border-slate-500 hover:text-white cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-emerald-400" />
            Copied
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            Copy
          </>
        )}
      </button>
    </div>
  );
}

export function ComparisonView({ result }: ComparisonViewProps) {
  const { stateless, hindsight, memoryTrace } = result;

  const statelessPct = Math.round(stateless.confidence * 100);
  const hindsightPct = Math.round(hindsight.confidence * 100);
  const deltaPct = hindsightPct - statelessPct;
  const memoryOverheadMs =
    memoryTrace.recallLatencyMs + memoryTrace.reflectLatencyMs;

  return (
    <section aria-label="Stateless vs Hindsight Diagnosis Comparison" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-cyan-400" />
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-300">
            3. Side-by-Side Triage Comparison
          </h2>
        </div>
        <span className="font-mono text-xs text-slate-400">
          Bank <span className="text-slate-200">{memoryTrace.bankId}</span> ·{" "}
          <span className="text-emerald-300">
            {memoryTrace.memoryCount} memories recalled
          </span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* LEFT CARD: Stateless Baseline */}
        <article className="flex flex-col rounded-2xl border border-slate-800 bg-[#111827]/75 p-5 shadow-lg">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/90 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/70 text-slate-300">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-200">
                  Stateless LLM (No Memory)
                </h3>
                <p className="text-xs text-slate-400">
                  Pure prompt baseline · blind to past outages
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-amber-300">
                {statelessPct}% conf
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-slate-400">
                <Clock className="h-3 w-3" />
                {stateless.latencyMs}ms
              </span>
            </div>
          </div>

          <div className="mt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-slate-900/90 px-3 py-1 font-mono text-[11px] text-slate-400">
              <FileWarning className="h-3.5 w-3.5 text-amber-400/80" />
              0 Past Incidents Cited · No Institutional Guardrails
            </span>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Assumed Root Cause
              </h4>
              <p className="mt-1.5 rounded-xl border border-slate-800 bg-[#0B111D] p-3 text-sm leading-relaxed text-slate-300">
                {stateless.rootCause}
              </p>
            </div>

            {stateless.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-950/15 p-3">
                <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Generic Caveats
                </h4>
                <ul className="mt-1.5 space-y-1 text-xs text-amber-100/80">
                  {stateless.warnings.map((w, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-amber-400">•</span>
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Generic Commands
              </h4>
              <div className="mt-1.5 space-y-2">
                {stateless.commands.map((cmd, idx) => (
                  <CommandRow key={idx} command={cmd} />
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Remediation Steps
              </h4>
              <ol className="mt-1.5 space-y-1.5 text-xs text-slate-300">
                {stateless.remediationSteps.map((step, idx) => (
                  <li key={idx} className="flex gap-2.5 rounded-lg bg-[#0B111D]/70 px-3 py-2">
                    <span className="font-mono text-slate-500">{idx + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </article>

        {/* RIGHT CARD: RecallOps (Hindsight Memory) */}
        <article className="flex flex-col rounded-2xl border border-emerald-500/45 bg-[#111827] p-5 shadow-[0_0_36px_-12px_rgba(16,185,129,0.35)]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-emerald-500/20 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
                <BrainCircuit className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">
                  RecallOps (Hindsight Memory)
                </h3>
                <p className="text-xs text-emerald-300/80">
                  TEMPR Recall + Reflect + Institutional Guardrails
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
                {hindsightPct}% conf
                {deltaPct !== 0 && (
                  <span className="ml-1 text-cyan-300">
                    ({deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`})
                  </span>
                )}
              </span>
              <span className="rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 text-cyan-200">
                {memoryTrace.memoryCount} memories
              </span>
              <span
                title={`Recall ${memoryTrace.recallLatencyMs}ms + Reflect ${memoryTrace.reflectLatencyMs}ms + LLM ${hindsight.latencyMs}ms`}
                className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-slate-300"
              >
                <Clock className="h-3 w-3 text-cyan-400" />
                {memoryOverheadMs > 0
                  ? `${memoryOverheadMs}ms mem + ${hindsight.latencyMs}ms`
                  : `${hindsight.latencyMs}ms`}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {/* Root Cause */}
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90">
                Memory-Grounded Root Cause
              </h4>
              <p className="mt-1.5 rounded-xl border border-emerald-500/25 bg-[#0A131F] p-3 text-sm leading-relaxed text-slate-100">
                {hindsight.rootCause}
              </p>
            </div>

            {/* Safety Guardrails & Prior Failed Fixes */}
            {hindsight.warnings.length > 0 && (
              <div className="rounded-xl border border-rose-500/45 bg-rose-950/30 p-3.5 shadow-inner">
                <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-300">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  Safety Guardrails & Prior Failed Fixes
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-rose-100">
                  {hindsight.warnings.map((warning, idx) => (
                    <li key={idx} className="flex gap-2">
                      <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                      <span>{warning}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Cited Past Incidents */}
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300/90">
                Cited Past Incidents ({hindsight.citedIncidents.length})
              </h4>
              {hindsight.citedIncidents.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {hindsight.citedIncidents.map((citation, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-cyan-500/35 bg-cyan-950/40 px-2.5 py-1 text-xs text-cyan-100"
                    >
                      {citation}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1.5 rounded-lg border border-slate-800 bg-[#0B111D] px-3 py-2 text-xs text-slate-400">
                  No past incidents cited (Cold Start bank or no prior match yet).
                </p>
              )}
            </div>

            {/* Verified Runbook Commands */}
            <div>
              <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90">
                <Terminal className="h-3.5 w-3.5" />
                Verified Runbook Commands
              </h4>
              <div className="mt-1.5 space-y-2">
                {hindsight.commands.map((cmd, idx) => (
                  <CommandRow key={idx} command={cmd} />
                ))}
              </div>
            </div>

            {/* Ordered Remediation Steps */}
            <div>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90">
                Ordered Remediation Steps
              </h4>
              <ol className="mt-1.5 space-y-1.5 text-xs text-slate-100">
                {hindsight.remediationSteps.map((step, idx) => (
                  <li
                    key={idx}
                    className="flex gap-2.5 rounded-lg border border-emerald-500/15 bg-[#0B1320] px-3 py-2"
                  >
                    <span className="font-mono font-semibold text-emerald-400">
                      {idx + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
