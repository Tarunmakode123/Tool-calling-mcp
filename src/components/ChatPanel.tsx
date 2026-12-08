"use client";

import React, { useState } from "react";
import { Send, Sparkles, Wrench, Server, Bot, User } from "lucide-react";
import { AgentMode } from "@/lib/types";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: AgentMode;
  toolsUsed?: string[];
}

interface ChatPanelProps {
  mode: AgentMode;
  messages: ChatMessage[];
  isRunning: boolean;
  localMcpEnabled: boolean;
  githubMcpEnabled: boolean;
  onToggleLocalMcp: (val: boolean) => void;
  onToggleGithubMcp: (val: boolean) => void;
  onSend: (message: string) => void;
}

const FUNCTION_CALLING_PRESETS = [
  "Calculate (45 * 89) + 120 and convert that number from km to miles",
  "Check the weather in Mumbai and save a note with the forecast",
  "Analyze this text: 'An AI agent equals an LLM plus tools working in a reasoning loop.'",
];

const MCP_PRESETS = [
  "Check local MCP server diagnostics and generate a SHA-256 hash of the server name",
  "Use MCP calculator to compute 256 * 1024 and save it to MCP notes",
  "List my GitHub repositories or inspect Tarunmakode123/Tool-calling-mcp",
];

export function ChatPanel({
  mode,
  messages,
  isRunning,
  localMcpEnabled,
  githubMcpEnabled,
  onToggleLocalMcp,
  onToggleGithubMcp,
  onSend,
}: ChatPanelProps) {
  const [input, setInput] = useState("");

  const presets =
    mode === "function_calling" ? FUNCTION_CALLING_PRESETS : MCP_PRESETS;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isRunning) return;
    setInput("");
    onSend(trimmed);
  };

  return (
    <div className="flex flex-col h-full bg-zinc-950">
      {/* Mode Info Banner */}
      <div className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-900/40">
        {mode === "function_calling" ? (
          <div className="flex items-start gap-2.5">
            <Wrench className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-emerald-300">
                Method 1: Direct Function Calling (LangGraph + Gemini)
              </p>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                5 built-in tools (<code className="text-zinc-300">calculator</code>,{" "}
                <code className="text-zinc-300">text_analyzer</code>,{" "}
                <code className="text-zinc-300">get_weather</code>,{" "}
                <code className="text-zinc-300">unit_converter</code>,{" "}
                <code className="text-zinc-300">notes_manager</code>) are bound directly
                to Gemini inside the app.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-start gap-2.5">
              <Server className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-violet-300">
                  Method 2: Model Context Protocol (MCP Client → Servers)
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  This app acts as an <strong>MCP Client</strong> discovering tools via
                  JSON-RPC <code className="text-zinc-300">tools/list</code> and invoking
                  them via <code className="text-zinc-300">tools/call</code>.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pl-6">
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={localMcpEnabled}
                  onChange={(e) => onToggleLocalMcp(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-900 text-violet-500"
                />
                Local MCP Server (<code className="text-[11px] text-cyan-300">/api/mcp/local</code>)
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={githubMcpEnabled}
                  onChange={(e) => onToggleGithubMcp(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-900 text-violet-500"
                />
                Remote GitHub MCP Server
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="py-8 space-y-4">
            <div className="text-center space-y-1">
              <Sparkles className="w-7 h-7 text-amber-400 mx-auto mb-2" />
              <h3 className="text-sm font-semibold text-zinc-200">
                Try a Preset Prompt
              </h3>
              <p className="text-xs text-zinc-400">
                Watch how Gemini decides which tool to call and how the backend executes it.
              </p>
            </div>
            <div className="grid gap-2 max-w-xl mx-auto">
              {presets.map((preset) => (
                <button
                  key={preset}
                  onClick={() => onSend(preset)}
                  disabled={isRunning}
                  className="text-left text-xs px-3.5 py-2.5 rounded-lg border border-zinc-800 bg-zinc-900/50 hover:bg-zinc-900 hover:border-zinc-700 text-zinc-300 transition-colors disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {msg.role === "assistant" && (
                <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4 text-amber-400" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-amber-500/15 border border-amber-500/30 text-zinc-100"
                    : "bg-zinc-900 border border-zinc-800 text-zinc-200"
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.content}</div>
                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-zinc-800/80 flex flex-wrap gap-1.5">
                    {msg.toolsUsed.map((t, idx) => (
                      <span
                        key={`${t}-${idx}`}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-emerald-300 border border-zinc-700/70"
                      >
                        ⚙ {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {msg.role === "user" && (
                <div className="w-7 h-7 rounded-full bg-amber-500/20 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4 text-amber-300" />
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-zinc-800/80 bg-zinc-900/40"
      >
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === "function_calling"
                ? "Ask anything (e.g., math, weather, text analysis, notes)..."
                : "Ask anything using Local MCP or Remote GitHub MCP..."
            }
            disabled={isRunning}
            className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/60"
          />
          <button
            type="submit"
            disabled={isRunning || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
            Run
          </button>
        </div>
      </form>
    </div>
  );
}
