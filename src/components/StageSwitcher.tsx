"use client";

import { BrainCircuit, Database, Flame, Layers, Loader2, RotateCcw } from "lucide-react";
import type { BankStage } from "@/lib/schemas";

interface StageMeta {
  id: BankStage;
  title: string;
  subtitle: string;
  description: string;
  bankId: string;
  badgeText: string;
  accentClasses: string;
  activeRing: string;
  icon: typeof Database;
}

const STAGES: StageMeta[] = [
  {
    id: "day1",
    title: "Day 1",
    subtitle: "Cold Start",
    description:
      "Zero institutional history. Proves raw baseline behavior before any incidents are retained.",
    bankId: "recallops-day1",
    badgeText: "0 memories",
    accentClasses: "text-slate-300 bg-slate-800/80 border-slate-700",
    activeRing:
      "border-slate-400/60 bg-[#111827] shadow-[0_0_25px_-10px_rgba(148,163,184,0.35)]",
    icon: Layers,
  },
  {
    id: "day14",
    title: "Day 14",
    subtitle: "Pattern Recall",
    description:
      "2 weeks of postmortems retained. Recalls recent fixes and avoids known bad rollbacks.",
    bankId: "recallops-day14",
    badgeText: "~17 memories",
    accentClasses: "text-cyan-300 bg-cyan-950/60 border-cyan-500/30",
    activeRing:
      "border-cyan-400/60 bg-[#111827] shadow-[0_0_25px_-10px_rgba(34,211,238,0.35)]",
    icon: Database,
  },
  {
    id: "day30",
    title: "Day 30",
    subtitle: "Veteran Commander",
    description:
      "30 days of cross-service memory + SRE guardrails. Synthesizes recurring cascade risks.",
    bankId: "recallops-day30",
    badgeText: "~54 memories",
    accentClasses: "text-emerald-300 bg-emerald-950/60 border-emerald-500/30",
    activeRing:
      "border-emerald-400/70 bg-[#111827] shadow-[0_0_30px_-10px_rgba(16,185,129,0.4)]",
    icon: BrainCircuit,
  },
];

interface StageSwitcherProps {
  activeStage: BankStage;
  onSelectStage: (stage: BankStage) => void;
  bankCounts: Record<BankStage, number | null>;
  loadingCounts?: boolean;
  onResetDay1?: () => void;
  resettingDay1?: boolean;
}

export function StageSwitcher({
  activeStage,
  onSelectStage,
  bankCounts,
  loadingCounts = false,
  onResetDay1,
  resettingDay1 = false,
}: StageSwitcherProps) {
  return (
    <section aria-label="Memory Maturity Stage Selector" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flame className="h-4 w-4 text-emerald-400" />
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-300">
            1. Select Hindsight Memory Maturity Stage
          </h2>
        </div>
        <span className="font-mono text-xs text-slate-400">
          Active Bank:{" "}
          <span className="text-emerald-300">recallops-{activeStage}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {STAGES.map((stage) => {
          const isActive = activeStage === stage.id;
          const Icon = stage.icon;
          const liveCount = bankCounts[stage.id];
          const countLabel =
            liveCount !== null
              ? `${liveCount} ${liveCount === 1 ? "memory" : "memories"}`
              : loadingCounts
                ? "syncing..."
                : stage.badgeText;

          const showDay1Reset =
            stage.id === "day1" && liveCount !== null && liveCount > 0 && Boolean(onResetDay1);

          return (
            <div
              key={stage.id}
              className={`group relative flex flex-col justify-between rounded-xl border p-4 text-left transition-all duration-150 ${
                isActive
                  ? stage.activeRing
                  : "border-slate-800/90 bg-[#0F1623]/80 hover:border-slate-700 hover:bg-[#111827]"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectStage(stage.id)}
                aria-pressed={isActive}
                className="flex flex-col text-left cursor-pointer"
              >
                <div className="flex w-full items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-lg border ${
                        isActive
                          ? stage.accentClasses
                          : "border-slate-800 bg-slate-900/90 text-slate-400 group-hover:text-slate-200"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-100">
                          {stage.title}
                        </span>
                        <span className="text-xs font-medium text-slate-400">
                          · {stage.subtitle}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-500">
                        {stage.bankId}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${
                      isActive
                        ? stage.accentClasses
                        : "border-slate-800 bg-slate-900/80 text-slate-400"
                    }`}
                  >
                    {countLabel}
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  {stage.description}
                </p>
              </button>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {isActive ? (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Selected for parallel diagnosis
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Click to select
                  </span>
                )}

                {showDay1Reset && (
                  <button
                    type="button"
                    onClick={onResetDay1}
                    disabled={resettingDay1}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1 font-mono text-[10px] font-medium text-slate-300 transition-colors hover:border-rose-500/50 hover:text-rose-200 disabled:opacity-50 cursor-pointer"
                  >
                    {resettingDay1 ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3 w-3" />
                    )}
                    Reset Day 1 (0 mem)
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {activeStage === "day1" && (
        <div className="rounded-xl border border-slate-700/80 bg-[#0D1422] px-3.5 py-2.5 text-xs text-slate-300">
          <span className="font-semibold text-cyan-300">Tip:</span> Run Day 1 to see Cold
          Start, then switch to Day 30 to compare live Hindsight memory &amp; passing
          safety tests.
        </div>
      )}
    </section>
  );
}
