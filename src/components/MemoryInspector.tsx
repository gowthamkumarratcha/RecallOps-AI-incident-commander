"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import type { BankStage } from "@/lib/schemas";
import type { BankMemoryItem, MemoryListResponse, MemoryTrace } from "@/lib/types";

interface MemoryInspectorProps {
  activeStage: BankStage;
  memoryTrace: MemoryTrace | null;
  refreshTrigger: number;
}

type InspectorTab = "trace" | "explorer";

export function MemoryInspector({
  activeStage,
  memoryTrace,
  refreshTrigger,
}: MemoryInspectorProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>("trace");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Bank Explorer state
  const [searchQuery, setSearchQuery] = useState("");
  const [explorerData, setExplorerData] = useState<MemoryListResponse | null>(null);
  const [loadingExplorer, setLoadingExplorer] = useState(false);
  const [explorerError, setExplorerError] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const fetchBankExplorer = useCallback(
    async (stage: BankStage, query: string) => {
      setLoadingExplorer(true);
      setExplorerError(null);
      try {
        const params = new URLSearchParams({ stage });
        if (query.trim()) {
          params.set("q", query.trim());
        }
        const res = await fetch(`/api/memory?${params.toString()}`);
        const data = (await res.json()) as MemoryListResponse;
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setExplorerData(data);
      } catch (err) {
        setExplorerError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoadingExplorer(false);
      }
    },
    []
  );

  useEffect(() => {
    if (activeTab !== "explorer") {
      return;
    }

    const timer = setTimeout(() => {
      void fetchBankExplorer(activeStage, searchQuery);
    }, 150);

    return () => clearTimeout(timer);
  }, [activeTab, activeStage, refreshTrigger, fetchBankExplorer, searchQuery]);

  const handleExplorerSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchBankExplorer(activeStage, searchQuery);
  };

  return (
    <section
      aria-label="Hindsight Memory Inspector"
      className="rounded-2xl border border-slate-800/90 bg-[#111827]/95 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
            <Eye className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              5. Hindsight Memory Inspector
            </h2>
            <p className="text-xs text-slate-400">
              Inspect raw TEMPR recall hits, synthesized reflections, and live bank contents.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-800 bg-[#090D16] p-1">
          <button
            type="button"
            onClick={() => setActiveTab("trace")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "trace"
                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Live Recall & Reflect Trace
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("explorer")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "explorer"
                ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Bank Explorer (recallops-{activeStage})
          </button>
        </div>
      </div>

      {/* TAB 1: Live Recall & Reflect Trace */}
      {activeTab === "trace" && (
        <div className="mt-4 space-y-4">
          {!memoryTrace ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B111D] p-6 text-center text-xs text-slate-400">
              Run a parallel diagnosis above to inspect the live Hindsight{" "}
              <code className="font-mono text-cyan-300">recall()</code> and{" "}
              <code className="font-mono text-emerald-300">reflect()</code> trace.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-[#0B111D] p-3">
                  <p className="text-[11px] text-slate-400">Memory Bank</p>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-cyan-300">
                    {memoryTrace.bankId}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0B111D] p-3">
                  <p className="text-[11px] text-slate-400">Recalled Memories</p>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-300">
                    {memoryTrace.memoryCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0B111D] p-3">
                  <p className="text-[11px] text-slate-400">Recall Latency</p>
                  <p className="mt-0.5 flex items-center gap-1 font-mono text-xs font-semibold text-slate-200">
                    <Clock className="h-3 w-3 text-cyan-400" />
                    {memoryTrace.recallLatencyMs}ms
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0B111D] p-3">
                  <p className="text-[11px] text-slate-400">Reflect Latency</p>
                  <p className="mt-0.5 flex items-center gap-1 font-mono text-xs font-semibold text-slate-200">
                    <Clock className="h-3 w-3 text-emerald-400" />
                    {memoryTrace.reflectLatencyMs > 0
                      ? `${memoryTrace.reflectLatencyMs}ms`
                      : "Skipped (0 hits)"}
                  </p>
                </div>
              </div>

              {/* Synthesized Reflection Box */}
              <div className="rounded-xl border border-emerald-500/30 bg-[#0A131E] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Hindsight Reflect Synthesis
                </h3>
                {memoryTrace.reflectionText ? (
                  <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                    {memoryTrace.reflectionText}
                  </pre>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    No reflection generated (Cold Start bank or 0 recalled memories).
                  </p>
                )}
              </div>

              {/* Recalled Memory Cards */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Recalled Memory Items ({memoryTrace.recalledMemories.length})
                </h3>
                {memoryTrace.recalledMemories.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-[#0B111D] px-3 py-2.5 text-xs text-slate-400">
                    0 memories returned from {memoryTrace.bankId}.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {memoryTrace.recalledMemories.map((item) => {
                      const isExpanded = Boolean(expandedIds[item.id]);
                      const isFailedFeedback =
                        item.metadata?.outcome === "failed" ||
                        item.text.includes("SUGGESTED FIX FAILED");

                      return (
                        <div
                          key={item.id}
                          className={`rounded-xl border bg-[#0B111D] transition-colors ${
                            isFailedFeedback
                              ? "border-rose-500/35"
                              : "border-slate-800"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left cursor-pointer"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                              ) : (
                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                              )}
                              <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                                {item.documentId || item.id.slice(0, 8)}
                              </span>
                              {item.type && (
                                <span className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                                  {item.type}
                                </span>
                              )}
                              <span className="truncate text-xs text-slate-200">
                                {item.text}
                              </span>
                            </div>

                            {item.score !== null && (
                              <span className="shrink-0 font-mono text-[11px] text-emerald-300">
                                {item.score.toFixed(3)}
                              </span>
                            )}
                          </button>

                          {isExpanded && (
                            <div className="border-t border-slate-800/80 px-4 py-3 space-y-2">
                              <p className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                                {item.text}
                              </p>
                              <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                                {item.context && (
                                  <span className="rounded bg-slate-900 px-2 py-0.5">
                                    context: {item.context}
                                  </span>
                                )}
                                {item.occurredStart && (
                                  <span className="rounded bg-slate-900 px-2 py-0.5">
                                    occurred: {item.occurredStart}
                                  </span>
                                )}
                                {item.tags?.map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded border border-slate-800 bg-slate-900/80 px-2 py-0.5 text-cyan-300"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Bank Explorer */}
      {activeTab === "explorer" && (
        <div className="mt-4 space-y-4">
          <form
            onSubmit={handleExplorerSearch}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search recallops-${activeStage} (e.g. pgbouncer, jwks, promo:flash, INC-104)...`}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090D16] py-2 pl-9 pr-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-cyan-500/70 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loadingExplorer}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
            >
              {loadingExplorer ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Query Bank
            </button>
          </form>

          {explorerError && (
            <p className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {explorerError}
            </p>
          )}

          {explorerData && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  Showing{" "}
                  <span className="font-mono text-slate-200">
                    {explorerData.memories.length}
                  </span>{" "}
                  of{" "}
                  <span className="font-mono text-emerald-300">
                    {explorerData.total}
                  </span>{" "}
                  total memory units in{" "}
                  <span className="font-mono text-cyan-300">
                    {explorerData.bankId}
                  </span>
                </span>
              </div>

              {explorerData.reflection && (
                <div className="rounded-xl border border-emerald-500/30 bg-[#0A131E] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    Query Reflection
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap font-mono text-xs text-slate-200">
                    {explorerData.reflection}
                  </p>
                </div>
              )}

              {explorerData.memories.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 bg-[#0B111D] p-6 text-center text-xs text-slate-400">
                  No memories stored in{" "}
                  <span className="font-mono text-slate-200">
                    {explorerData.bankId}
                  </span>{" "}
                  yet.
                </div>
              ) : (
                <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                  {explorerData.memories.map((mem: BankMemoryItem) => {
                    const text = mem.text ?? "";
                    const isResolution =
                      text.includes("LIVE-RESOLUTION") ||
                      (typeof mem.context === "string" &&
                        mem.context.startsWith("resolution:"));
                    const factType = mem.fact_type ?? mem.type ?? "fact";

                    return (
                      <div
                        key={mem.id}
                        className={`rounded-xl border p-3 ${
                          isResolution
                            ? "border-emerald-500/40 bg-emerald-950/15"
                            : "border-slate-800 bg-[#0B111D]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                              {mem.document_id || mem.id.slice(0, 8)}
                            </span>
                            <span className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                              {factType}
                            </span>
                            {isResolution && (
                              <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                                live feedback
                              </span>
                            )}
                          </div>
                          {(mem.occurred_start || mem.date || mem.mentioned_at) && (
                            <span className="font-mono text-[10px] text-slate-500">
                              {mem.occurred_start || mem.date || mem.mentioned_at}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-200">
                          {text}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
