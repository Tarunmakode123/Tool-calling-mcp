"use client";

import React, { useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Cpu,
  Terminal,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Network,
  MessageSquareCode,
  Layers,
} from "lucide-react";
import { XRayEvent, XRayPhase } from "@/lib/types";

interface XRayInspectorProps {
  events: XRayEvent[];
  isRunning: boolean;
  onClear: () => void;
}

const PHASE_META: Record<
  XRayPhase,
  { label: string; colorClass: string; icon: React.ReactNode }
> = {
  mcp_handshake: {
    label: "MCP HANDSHAKE",
    colorClass: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    icon: <Network className="w-3.5 h-3.5" />,
  },
  setup: {
    label: "SCHEMA BINDING",
    colorClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    icon: <Layers className="w-3.5 h-3.5" />,
  },
  llm_request: {
    label: "LLM REQUEST",
    colorClass: "bg-zinc-500/20 text-zinc-300 border-zinc-500/30",
    icon: <Cpu className="w-3.5 h-3.5" />,
  },
  llm_decision: {
    label: "LLM DECISION",
    colorClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    icon: <Activity className="w-3.5 h-3.5" />,
  },
  tool_execution: {
    label: "DIRECT TOOL CALL",
    colorClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: <Wrench className="w-3.5 h-3.5" />,
  },
  mcp_rpc: {
    label: "MCP JSON-RPC",
    colorClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    icon: <Terminal className="w-3.5 h-3.5" />,
  },
  tool_feedback: {
    label: "TOOL MESSAGE",
    colorClass: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    icon: <MessageSquareCode className="w-3.5 h-3.5" />,
  },
  final_answer: {
    label: "FINAL ANSWER",
    colorClass: "bg-green-500/15 text-green-300 border-green-500/30",
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  error: {
    label: "ERROR",
    colorClass: "bg-red-500/15 text-red-300 border-red-500/30",
    icon: <AlertCircle className="w-3.5 h-3.5" />,
  },
};

export function XRayInspector({ events, isRunning, onClear }: XRayInspectorProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950 border-l border-zinc-800/80">
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800/80 bg-zinc-900/50">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Backend X-Ray Inspector
          </h2>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
            {events.length} step{events.length === 1 ? "" : "s"}
          </span>
          {isRunning && (
            <span className="flex items-center gap-1.5 text-[11px] text-amber-400">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              Streaming...
            </span>
          )}
        </div>
        {events.length > 0 && (
          <button
            onClick={onClear}
            className="text-xs text-zinc-400 hover:text-zinc-200 px-2 py-1 rounded hover:bg-zinc-800 transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {events.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 text-zinc-500">
            <Terminal className="w-10 h-10 mb-3 text-zinc-700" />
            <p className="text-sm font-medium text-zinc-300">
              No Backend Trace Yet
            </p>
            <p className="text-xs mt-1.5 max-w-sm leading-relaxed">
              Send a prompt on the left to inspect every internal step: tool schemas sent
              to Gemini, the LLM&apos;s raw <code className="text-amber-300">tool_calls</code>{" "}
              decision, MCP JSON-RPC packets, and the LangGraph feedback loop.
            </p>
          </div>
        ) : (
          events.map((evt) => {
            const meta = PHASE_META[evt.phase] ?? PHASE_META.setup;
            const isExpanded = !!expandedIds[evt.id];

            return (
              <div
                key={evt.id}
                className="rounded-lg border border-zinc-800/90 bg-zinc-900/40 overflow-hidden"
              >
                <div className="p-3">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono text-zinc-500">
                        #{evt.step}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${meta.colorClass}`}
                      >
                        {meta.icon}
                        {meta.label}
                      </span>
                      <span className="text-xs font-medium text-zinc-100">
                        {evt.title}
                      </span>
                    </div>
                    {typeof evt.durationMs === "number" && (
                      <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                        {evt.durationMs}ms
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {evt.summary}
                  </p>

                  {evt.data !== undefined && (
                    <button
                      onClick={() => toggleExpand(evt.id)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      {isExpanded ? "Hide Raw Payload" : "Inspect Raw JSON Payload"}
                    </button>
                  )}
                </div>

                {isExpanded && evt.data !== undefined && (
                  <div className="border-t border-zinc-800/80 bg-zinc-950/90 p-3 overflow-x-auto">
                    <pre className="text-[11px] font-mono text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                      {JSON.stringify(evt.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
