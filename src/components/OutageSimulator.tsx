"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  GitCommit,
  Loader2,
  Play,
  Server,
  ShieldAlert,
  Terminal,
  Zap,
} from "lucide-react";
import { OUTAGE_PRESETS, type OutagePreset } from "@/lib/seed-data";
import type { BankStage, IncidentInput } from "@/lib/schemas";

interface OutageSimulatorProps {
  activeStage: BankStage;
  formState: Omit<IncidentInput, "bankStage">;
  onChangeForm: (next: Omit<IncidentInput, "bankStage">) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
}

const SEVERITIES = ["SEV-1", "SEV-2", "SEV-3"] as const;

const LOADING_STEPS = [
  "1. Querying Hindsight TEMPR Recall",
  "2. Synthesizing Reflections & Guardrails",
  "3. Running Parallel Groq Diagnosis...",
];

export function OutageSimulator({
  activeStage,
  formState,
  onChangeForm,
  onAnalyze,
  isAnalyzing,
}: OutageSimulatorProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [activePresetId, setActivePresetId] = useState<string>(OUTAGE_PRESETS[0].id);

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

  const handleAnalyzeClick = () => {
    setElapsedMs(0);
    onAnalyze();
  };

  const handleSelectPreset = (preset: OutagePreset) => {
    setActivePresetId(preset.id);
    onChangeForm({
      service: preset.service,
      severity: preset.severity,
      recentCommit: preset.recentCommit,
      errorLog: preset.errorLog,
    });
  };

  const activeStepIndex =
    elapsedMs < 1800 ? 0 : elapsedMs < 5500 ? 1 : 2;

  return (
    <section
      aria-label="Live Production Outage Simulator"
      className="rounded-2xl border border-slate-800/90 bg-[#111827]/95 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <Zap className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              2. Production Outage Simulator
            </h2>
            <p className="text-xs text-slate-400">
              Load a real-world incident preset or paste custom logs to benchmark Stateless vs. Hindsight.
            </p>
          </div>
        </div>

        <span className="rounded-md border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[11px] text-slate-300">
          Target Bank: <span className="text-cyan-300">recallops-{activeStage}</span>
        </span>
      </div>

      {/* 3 One-Click Outage Presets */}
      <div className="mt-4">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          One-Click Demo Presets
        </p>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {OUTAGE_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset)}
                disabled={isAnalyzing}
                className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer disabled:opacity-60 ${
                  isSelected
                    ? "border-cyan-500/60 bg-cyan-950/25 shadow-[0_0_20px_-10px_rgba(6,182,212,0.5)]"
                    : "border-slate-800 bg-[#0B111D] hover:border-slate-700 hover:bg-slate-900/90"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-cyan-300">
                    {preset.service}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                      preset.severity === "SEV-1"
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    }`}
                  >
                    {preset.severity}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-slate-100">
                  {preset.title}
                </p>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                  {preset.summary}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Incident Parameters */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Server className="h-3.5 w-3.5 text-slate-400" />
            Service
          </span>
          <input
            type="text"
            value={formState.service}
            onChange={(e) => {
              setActivePresetId("");
              onChangeForm({ ...formState, service: e.target.value });
            }}
            placeholder="checkout-api"
            className="w-full rounded-lg border border-slate-700/80 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <ShieldAlert className="h-3.5 w-3.5 text-slate-400" />
            Severity
          </span>
          <select
            value={formState.severity}
            onChange={(e) => {
              setActivePresetId("");
              onChangeForm({ ...formState, severity: e.target.value });
            }}
            className="w-full rounded-lg border border-slate-700/80 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-500/70 focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
          >
            {SEVERITIES.map((sev) => (
              <option key={sev} value={sev}>
                {sev}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <GitCommit className="h-3.5 w-3.5 text-slate-400" />
            Recent Commit SHA (optional)
          </span>
          <input
            type="text"
            value={formState.recentCommit ?? ""}
            onChange={(e) => {
              setActivePresetId("");
              onChangeForm({ ...formState, recentCommit: e.target.value });
            }}
            placeholder="d8e21a"
            className="w-full rounded-lg border border-slate-700/80 bg-[#090D16] px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
          />
        </label>
      </div>

      {/* Error Log Input */}
      <div className="mt-3 space-y-1.5">
        <label className="flex items-center justify-between text-xs font-medium text-slate-300">
          <span className="flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-slate-400" />
            Production Error Log / Stack Trace
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {formState.errorLog.length} chars
          </span>
        </label>
        <textarea
          rows={5}
          value={formState.errorLog}
          onChange={(e) => {
            setActivePresetId("");
            onChangeForm({ ...formState, errorLog: e.target.value });
          }}
          placeholder="Paste error logs, SQL errors, or stack traces..."
          className="w-full rounded-xl border border-slate-700/80 bg-[#090D16] p-3 font-mono text-xs leading-relaxed text-emerald-100/90 placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
        />
      </div>

      {/* Action Bar + Multi-Step Progress Banner */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={handleAnalyzeClick}
          disabled={
            isAnalyzing ||
            !formState.service.trim() ||
            !formState.errorLog.trim()
          }
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition-all hover:from-emerald-400 hover:to-cyan-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing Outage ({(elapsedMs / 1000).toFixed(1)}s)...
            </>
          ) : (
            <>
              <Play className="h-4 w-4 fill-current" />
              Run Parallel Diagnosis (Stateless vs. Hindsight)
            </>
          )}
        </button>

        <p className="text-xs text-slate-400">
          Executes Track A (Stateless Groq) and Track B (Hindsight Recall + Reflect + Groq) simultaneously.
        </p>
      </div>

      {isAnalyzing && (
        <div
          role="status"
          aria-live="polite"
          className="mt-4 rounded-xl border border-cyan-500/30 bg-[#0B1322] p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
              <Activity className="h-4 w-4 animate-pulse" />
              <span>Live Hindsight + Groq Execution Pipeline</span>
            </div>
            <span className="rounded bg-cyan-950/80 px-2 py-0.5 font-mono text-xs text-cyan-200 border border-cyan-500/30">
              Elapsed: {(elapsedMs / 1000).toFixed(1)}s
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {LOADING_STEPS.map((stepLabel, idx) => {
              const isDone = idx < activeStepIndex;
              const isCurrent = idx === activeStepIndex;
              return (
                <div
                  key={stepLabel}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    isCurrent
                      ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-200"
                      : isDone
                        ? "border-cyan-500/30 bg-cyan-950/30 text-cyan-300"
                        : "border-slate-800 bg-slate-900/50 text-slate-500"
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isCurrent
                        ? "bg-emerald-400 animate-ping"
                        : isDone
                          ? "bg-cyan-400"
                          : "bg-slate-700"
                    }`}
                  />
                  <span className="truncate">{stepLabel}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
