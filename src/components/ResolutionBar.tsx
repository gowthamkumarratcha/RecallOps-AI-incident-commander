"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  ShieldX,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { BankStage, IncidentInput, ResolutionOutcome } from "@/lib/schemas";
import type { AnalyzeResponse, ResolveResponse } from "@/lib/types";

interface ResolutionBarProps {
  activeStage: BankStage;
  incident: Omit<IncidentInput, "bankStage">;
  analysis: AnalyzeResponse;
  onResolved: (stage: BankStage) => void;
  onRerunOutage: () => void;
  isAnalyzing: boolean;
}

function getRealisticFailurePrefill(service: string): {
  suggestedFix: string;
  actualFix: string;
  engineerNote: string;
} {
  const s = service.toLowerCase();
  if (s.includes("auth") || s.includes("jwt")) {
    return {
      suggestedFix: "kubectl rollout undo deployment/auth-jwt-svc",
      actualFix: "redis-cli DEL jwks:public_keys:v2",
      engineerNote:
        "Rolling back auth-jwt-svc took 6m and failed because Redis kept caching stale JWKS keys. Deleting jwks:public_keys:v2 fixed 401s immediately.",
    };
  }
  if (s.includes("cart") || s.includes("redis")) {
    return {
      suggestedFix: "kubectl scale deployment/cart-worker --replicas=36",
      actualFix:
        "kubectl set env deployment/cart-worker FF_CART_L1_CACHE=true && redis-cli MEMORY PURGE",
      engineerNote:
        "Scaling cart-worker replicas worsened Redis hotkey contention on promo:flash:inventory. Enabling FF_CART_L1_CACHE=true and running MEMORY PURGE stabilized memory.",
    };
  }
  return {
    suggestedFix: "kubectl rollout restart deployment/checkout-api",
    actualFix:
      "psql -p 6432 pgbouncer -c 'SET default_pool_size = 80;' && psql -p 6432 pgbouncer -c 'RECONNECT;'",
    engineerNote:
      "Restarting checkout-api pods at peak traffic triggered a thundering-herd reconnect storm and prolonged the 502 outage. Raising PgBouncer pool size and running RECONNECT resolved it without downtime.",
  };
}

export function ResolutionBar({
  activeStage,
  incident,
  analysis,
  onResolved,
  onRerunOutage,
  isAnalyzing,
}: ResolutionBarProps) {
  const [outcome, setOutcome] = useState<ResolutionOutcome>("worked");
  const [suggestedFix, setSuggestedFix] = useState(
    analysis.hindsight.commands[0] ?? analysis.stateless.commands[0] ?? ""
  );
  const [actualFix, setActualFix] = useState(
    analysis.hindsight.commands.join(" && ") ||
      analysis.stateless.commands[0] ||
      ""
  );
  const [engineerNote, setEngineerNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retainedResult, setRetainedResult] = useState<ResolveResponse | null>(
    null
  );

  const handlePrefillFailure = () => {
    const prefill = getRealisticFailurePrefill(incident.service);
    setOutcome("failed");
    setSuggestedFix(prefill.suggestedFix);
    setActualFix(prefill.actualFix);
    setEngineerNote(prefill.engineerNote);
    setRetainedResult(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!actualFix.trim() || !engineerNote.trim()) {
      setErrorMsg("Please provide both the actual fix applied and an engineer note.");
      return;
    }

    setSubmitting(true);
    try {
      const errorSummary = `${incident.service} (${incident.severity}): ${incident.errorLog
        .split("\n")[0]
        .slice(0, 180)}`;

      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankStage: activeStage,
          service: incident.service,
          errorSummary,
          suggestedFix: suggestedFix.trim() || "Baseline diagnosis fix",
          outcome,
          actualFix: actualFix.trim(),
          engineerNote: engineerNote.trim(),
        }),
      });

      const data = (await res.json()) as ResolveResponse;
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      setRetainedResult(data);
      onResolved(activeStage);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Incident Resolution Feedback Loop"
      className="rounded-2xl border border-slate-800/90 bg-[#111827]/95 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              4. Close the Loop — Teach RecallOps From This Incident
            </h2>
            <p className="text-xs text-slate-400">
              Retains verified wins or failed-fix guardrails synchronously into{" "}
              <span className="font-mono text-cyan-300">recallops-{activeStage}</span>.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePrefillFailure}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-950/60 cursor-pointer"
        >
          <ShieldX className="h-3.5 w-3.5 text-rose-400" />
          Prefill Realistic Failure Note
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {/* Outcome Toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOutcome("worked")}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              outcome === "worked"
                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200 shadow-[0_0_20px_-10px_rgba(16,185,129,0.6)]"
                : "border-slate-800 bg-[#0B111D] text-slate-400 hover:border-slate-700 hover:text-slate-200"
            }`}
          >
            <ThumbsUp className="h-3.5 w-3.5" />
            Fix Worked (Reinforce)
          </button>

          <button
            type="button"
            onClick={() => setOutcome("failed")}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
              outcome === "failed"
                ? "border-rose-500/60 bg-rose-500/15 text-rose-200 shadow-[0_0_20px_-10px_rgba(244,63,94,0.6)]"
                : "border-slate-800 bg-[#0B111D] text-slate-400 hover:border-slate-700 hover:text-slate-200"
            }`}
          >
            <ThumbsDown className="h-3.5 w-3.5" />
            Fix Failed (Log Guardrail)
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">
              Attempted / Suggested Fix
            </span>
            <input
              type="text"
              value={suggestedFix}
              onChange={(e) => setSuggestedFix(e.target.value)}
              placeholder="e.g. Restart checkout-api pods"
              className="w-full rounded-lg border border-slate-700/80 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">
              Actual Fix That Resolved Outage
            </span>
            <input
              type="text"
              value={actualFix}
              onChange={(e) => setActualFix(e.target.value)}
              placeholder="e.g. psql -p 6432 pgbouncer -c 'RECONNECT;'"
              className="w-full rounded-lg border border-slate-700/80 bg-[#090D16] px-3 py-2 font-mono text-xs text-emerald-200 placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-slate-300">
            SRE Post-Incident Note (retained in Hindsight memory)
          </span>
          <textarea
            rows={2}
            value={engineerNote}
            onChange={(e) => setEngineerNote(e.target.value)}
            placeholder="Describe what worked, what failed, and any blast-radius guardrails for the next on-call engineer..."
            className="w-full rounded-xl border border-slate-700/80 bg-[#090D16] p-3 text-xs leading-relaxed text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none"
          />
        </label>

        {errorMsg && (
          <p className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Retaining into Hindsight...
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                Retain Resolution to {`recallops-${activeStage}`}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onRerunOutage}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-4 py-2 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-900/50 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Re-Run Same Outage to Verify Learning
          </button>
        </div>
      </form>

      {retainedResult && (
        <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>
                Retained into {retainedResult.bankId} ({retainedResult.outcome.toUpperCase()})
              </span>
            </div>
            <button
              type="button"
              onClick={onRerunOutage}
              disabled={isAnalyzing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Re-Run Same Outage Now
            </button>
          </div>
          <p className="mt-2 font-mono text-[11px] leading-relaxed text-emerald-100/90">
            {retainedResult.retainedText}
          </p>
        </div>
      )}
    </section>
  );
}
