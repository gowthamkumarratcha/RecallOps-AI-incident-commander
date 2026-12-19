"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Database,
  Loader2,
  Radio,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { AgentExecutionConsole } from "@/components/AgentExecutionConsole";
import { ComparisonView } from "@/components/ComparisonView";
import { MemoryInspector } from "@/components/MemoryInspector";
import { OutageSimulator } from "@/components/OutageSimulator";
import { ResolutionBar } from "@/components/ResolutionBar";
import { StageSwitcher } from "@/components/StageSwitcher";
import type { BankStage, IncidentInput } from "@/lib/schemas";
import { OUTAGE_PRESETS } from "@/lib/seed-data";
import type {
  AnalyzeResponse,
  HealthResponse,
  MemoryListResponse,
  SeedResponse,
} from "@/lib/types";

const INITIAL_FORM: Omit<IncidentInput, "bankStage"> = {
  service: OUTAGE_PRESETS[0].service,
  severity: OUTAGE_PRESETS[0].severity,
  recentCommit: OUTAGE_PRESETS[0].recentCommit,
  errorLog: OUTAGE_PRESETS[0].errorLog,
};

export default function Home() {
  const [activeStage, setActiveStage] = useState<BankStage>("day30");
  const [formState, setFormState] =
    useState<Omit<IncidentInput, "bankStage">>(INITIAL_FORM);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [bankCounts, setBankCounts] = useState<Record<BankStage, number | null>>({
    day1: null,
    day14: null,
    day30: null,
  });
  const [loadingCounts, setLoadingCounts] = useState(true);

  const [seeding, setSeeding] = useState(false);
  const [resettingDay1, setResettingDay1] = useState(false);
  const [seedSuccessMsg, setSeedSuccessMsg] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [analysisVersion, setAnalysisVersion] = useState(0);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [memoryRefreshTick, setMemoryRefreshTick] = useState(0);

  const refreshBankCount = useCallback(async (stage: BankStage) => {
    try {
      const res = await fetch(`/api/memory?stage=${stage}`);
      if (!res.ok) return;
      const data = (await res.json()) as MemoryListResponse;
      setBankCounts((prev) => ({ ...prev, [stage]: data.total }));
    } catch {
      // Non-fatal badge refresh
    }
  }, []);

  const refreshAllCounts = useCallback(async () => {
    setLoadingCounts(true);
    try {
      await Promise.all([
        refreshBankCount("day1"),
        refreshBankCount("day14"),
        refreshBankCount("day30"),
      ]);
    } finally {
      setLoadingCounts(false);
    }
  }, [refreshBankCount]);

  useEffect(() => {
    const loadInitial = async () => {
      try {
        const res = await fetch("/api/health");
        if (res.ok) {
          const data = (await res.json()) as HealthResponse;
          setHealth(data);
        }
      } catch {
        // Keep health null if offline
      }
      await refreshAllCounts();
    };
    void loadInitial();
  }, [refreshAllCounts]);

  const handleSeedBanks = async () => {
    setSeeding(true);
    setErrorBanner(null);
    setSeedSuccessMsg(null);
    try {
      const res = await fetch("/api/seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as SeedResponse;
      if (!res.ok) {
        throw new Error(data.error || `Seed failed with HTTP ${res.status}`);
      }
      setBankCounts({
        day1: data.banks.day1.count,
        day14: data.banks.day14.count,
        day30: data.banks.day30.count,
      });
      setSeedSuccessMsg(
        `Demo banks verified: Day 1 (${data.banks.day1.count}), Day 14 (${data.banks.day14.count}), Day 30 (${data.banks.day30.count}).`
      );
      setMemoryRefreshTick((t) => t + 1);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setSeeding(false);
    }
  };

  const runAnalysis = useCallback(async () => {
    setIsAnalyzing(true);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankStage: activeStage,
          service: formState.service.trim(),
          severity: formState.severity.trim(),
          errorLog: formState.errorLog.trim(),
          ...(formState.recentCommit?.trim()
            ? { recentCommit: formState.recentCommit.trim() }
            : {}),
        }),
      });

      const data = (await res.json()) as AnalyzeResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Analysis failed with HTTP ${res.status}`);
      }

      setAnalysis(data);
      setAnalysisVersion((v) => v + 1);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setIsAnalyzing(false);
    }
  }, [activeStage, formState]);

  const handleResetDay1 = useCallback(async () => {
    setResettingDay1(true);
    setErrorBanner(null);
    setSeedSuccessMsg(null);
    try {
      const res = await fetch("/api/memory?stage=day1", {
        method: "DELETE",
      });
      const data = (await res.json()) as { count?: number; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Reset Day 1 failed with HTTP ${res.status}`);
      }
      setBankCounts((prev) => ({ ...prev, day1: data.count ?? 0 }));
      setSeedSuccessMsg("Reset recallops-day1 back to 0 memories (Cold Start).");
      setMemoryRefreshTick((t) => t + 1);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : String(err));
    } finally {
      setResettingDay1(false);
    }
  }, []);

  const handleResolved = useCallback(
    async (stage: BankStage) => {
      await refreshBankCount(stage);
      setMemoryRefreshTick((t) => t + 1);
    },
    [refreshBankCount]
  );

  return (
    <div className="war-room-grid min-h-screen flex-1">
      {/* Top Command Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#090D16]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 text-emerald-300 shadow-inner">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                  RecallOps
                </h1>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  SRE War Room
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Memory-Driven AI Incident Commander · Powered by Hindsight Cloud
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Hindsight Cloud Status Badge */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] ${
                health?.hindsightConnected
                  ? "border-emerald-500/35 bg-emerald-950/40 text-emerald-300"
                  : health === null
                    ? "border-slate-700 bg-slate-900 text-slate-400"
                    : "border-rose-500/40 bg-rose-950/40 text-rose-300"
              }`}
            >
              <Radio
                className={`h-3 w-3 ${
                  health?.hindsightConnected ? "text-emerald-400 animate-pulse" : ""
                }`}
              />
              <span>
                Hindsight Cloud:{" "}
                {health === null
                  ? "Checking..."
                  : health.hindsightConnected
                    ? "Connected"
                    : "Disconnected"}
              </span>
            </div>

            {/* LLM Status Badge */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] ${
                health?.llmMode === "groq"
                  ? "border-cyan-500/35 bg-cyan-950/40 text-cyan-200"
                  : "border-amber-500/35 bg-amber-950/40 text-amber-200"
              }`}
            >
              <Cpu className="h-3 w-3" />
              <span>
                LLM:{" "}
                {health === null
                  ? "Checking..."
                  : health.llmMode === "groq"
                    ? "Groq Live"
                    : "Preview Fallback"}
              </span>
            </div>

            {/* Seed / Verify Demo Banks Button */}
            <button
              type="button"
              onClick={handleSeedBanks}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:border-emerald-500/50 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {seeding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              ) : (
                <Database className="h-3.5 w-3.5 text-emerald-400" />
              )}
              {seeding ? "Verifying Banks..." : "Seed / Verify Demo Banks"}
            </button>
          </div>
        </div>
      </header>

      {/* Main War Room Content */}
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Notifications / Toasts */}
        {errorBanner && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-950/40 px-4 py-3 text-xs text-rose-100 shadow-lg"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-rose-300 hover:text-white cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {seedSuccessMsg && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-100 shadow-lg"
          >
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{seedSuccessMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setSeedSuccessMsg(null)}
              className="text-emerald-300 hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* 1. Stage Switcher */}
        <StageSwitcher
          activeStage={activeStage}
          onSelectStage={setActiveStage}
          bankCounts={bankCounts}
          loadingCounts={loadingCounts}
          onResetDay1={() => void handleResetDay1()}
          resettingDay1={resettingDay1}
        />

        {/* 2. Outage Simulator */}
        <OutageSimulator
          activeStage={activeStage}
          formState={formState}
          onChangeForm={setFormState}
          onAnalyze={() => void runAnalysis()}
          isAnalyzing={isAnalyzing}
        />

        {/* Multi-Agent Execution Console & Safety Test Runner */}
        <AgentExecutionConsole
          activeStage={activeStage}
          isAnalyzing={isAnalyzing}
          analysis={analysis}
        />

        {/* 3 & 4. Comparison View + Resolution Loop */}
        {analysis ? (
          <>
            <ComparisonView result={analysis} />
            <ResolutionBar
              key={analysisVersion}
              activeStage={activeStage}
              incident={formState}
              analysis={analysis}
              onResolved={(stage) => void handleResolved(stage)}
              onRerunOutage={() => void runAnalysis()}
              isAnalyzing={isAnalyzing}
            />
          </>
        ) : (
          <section className="rounded-2xl border border-dashed border-slate-800 bg-[#0D1422]/70 p-8 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-200">
              Ready for Parallel Incident Triage
            </h3>
            <p className="mx-auto mt-1 max-w-xl text-xs leading-relaxed text-slate-400">
              Pick a memory maturity stage (<span className="text-slate-200">Day 1</span>,{" "}
              <span className="text-cyan-300">Day 14</span>, or{" "}
              <span className="text-emerald-300">Day 30</span>), choose a preset outage above,
              and click <span className="text-emerald-300 font-medium">Run Parallel Diagnosis</span>{" "}
              to watch RecallOps compare a stateless LLM against Hindsight Cloud memory.
            </p>
          </section>
        )}

        {/* 5. Memory Inspector */}
        <MemoryInspector
          activeStage={activeStage}
          memoryTrace={analysis?.memoryTrace ?? null}
          refreshTrigger={memoryRefreshTick}
        />
      </main>
    </div>
  );
}
