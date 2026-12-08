"use client";

import React, { useEffect, useState } from "react";
import { Settings, BookOpen, X, Cpu } from "lucide-react";
import { ChatMessage, ChatPanel } from "@/components/ChatPanel";
import { XRayInspector } from "@/components/XRayInspector";
import { AgentMode, XRayEvent } from "@/lib/types";

export default function HomePage() {
  const [mode, setMode] = useState<AgentMode>("function_calling");
  const [localMcpEnabled, setLocalMcpEnabled] = useState(true);
  const [githubMcpEnabled, setGithubMcpEnabled] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [xrayEvents, setXrayEvents] = useState<XRayEvent[]>([]);
  const [isRunning, setIsRunning] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [githubPat, setGithubPat] = useState("");

  useEffect(() => {
    const savedGemini = localStorage.getItem("xray_gemini_key") || "";
    const savedGithub = localStorage.getItem("xray_github_pat") || "";
    setGeminiApiKey(savedGemini);
    setGithubPat(savedGithub);
  }, []);

  const saveKeys = () => {
    localStorage.setItem("xray_gemini_key", geminiApiKey.trim());
    localStorage.setItem("xray_github_pat", githubPat.trim());
    setShowSettings(false);
  };

  const handleSend = async (text: string) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
      mode,
    };

    const history = messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    setXrayEvents([]);
    setIsRunning(true);

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          mode,
          enabledSources: {
            localMcp: localMcpEnabled,
            githubMcp: githubMcpEnabled,
          },
          history,
          apiKeys: {
            geminiApiKey: geminiApiKey || undefined,
            githubPat: githubPat || undefined,
          },
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        let errMsg = `HTTP ${res.status} ${res.statusText}`;
        try {
          const parsedErr = JSON.parse(errText);
          if (parsedErr.error || parsedErr.message) {
            errMsg = parsedErr.error || parsedErr.message;
          }
        } catch {
          if (errText) errMsg = `${errMsg}: ${errText.slice(0, 300)}`;
        }
        throw new Error(errMsg);
      }

      if (!res.body) {
        throw new Error("No response stream from /api/agent");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let receivedTerminalEvent = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");

        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          const lines = chunk.split("\n");
          let eventType = "message";
          let dataStr = "";

          for (const line of lines) {
            if (line.startsWith("event:")) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataStr += line.slice(5).trim();
            }
          }

          if (!dataStr) continue;
          const parsed = JSON.parse(dataStr);

          if (eventType === "xray") {
            setXrayEvents((prev) => [...prev, parsed as XRayEvent]);
          } else if (eventType === "done") {
            receivedTerminalEvent = true;
            setMessages((prev) => [
              ...prev,
              {
                id: `assistant-${Date.now()}`,
                role: "assistant",
                content: parsed.answer,
                mode,
                toolsUsed: parsed.toolsUsed,
              },
            ]);
          } else if (eventType === "error") {
            receivedTerminalEvent = true;
            setMessages((prev) => [
              ...prev,
              {
                id: `err-${Date.now()}`,
                role: "assistant",
                content: `⚠️ Error: ${parsed.message}`,
                mode,
              },
            ]);
          }
        }
      }

      if (!receivedTerminalEvent) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            content:
              "⚠️ The backend stream ended without a response. Check your server logs or API Keys.",
            mode,
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `⚠️ Request failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
          mode,
        },
      ]);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="flex flex-col h-screen bg-zinc-950 text-zinc-100">
      {/* Top Navbar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-zinc-800/80 bg-zinc-900/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
            <Cpu className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-zinc-100">
              AI Agent = LLM + Tools{" "}
              <span className="text-amber-400 font-mono text-xs ml-1">X-Ray</span>
            </h1>
            <p className="text-[11px] text-zinc-400">
              Live Inspector for Function Calling vs. Model Context Protocol (MCP)
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-950 border border-zinc-800">
          <button
            onClick={() => setMode("function_calling")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === "function_calling"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            1. Function Calling
          </button>
          <button
            onClick={() => setMode("mcp")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === "mcp"
                ? "bg-violet-500/20 text-violet-300 border border-violet-500/30"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            2. MCP (Client-Server)
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowGuide(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-300 transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
            How It Works
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-300 transition-colors"
          >
            <Settings className="w-3.5 h-3.5 text-amber-400" />
            API Keys
          </button>
        </div>
      </header>

      {/* Main Split View */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0">
        <div className="min-h-0 flex flex-col">
          <ChatPanel
            mode={mode}
            messages={messages}
            isRunning={isRunning}
            localMcpEnabled={localMcpEnabled}
            githubMcpEnabled={githubMcpEnabled}
            onToggleLocalMcp={setLocalMcpEnabled}
            onToggleGithubMcp={setGithubMcpEnabled}
            onSend={handleSend}
          />
        </div>
        <div className="min-h-0 flex flex-col">
          <XRayInspector
            events={xrayEvents}
            isRunning={isRunning}
            onClear={() => setXrayEvents([])}
          />
        </div>
      </main>

      {/* API Keys Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-100">
                API Keys (Optional Override)
              </h3>
              <button
                onClick={() => setShowSettings(false)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              If you already set <code className="text-zinc-300">.env.local</code> or
              Vercel Environment Variables, leave these blank. Otherwise, paste your
              keys here (stored only in your browser&apos;s localStorage).
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Gemini API Key (Free from Google AI Studio)
                </label>
                <input
                  type="password"
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="AIza..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  GitHub PAT (For Remote GitHub MCP Server)
                </label>
                <input
                  type="password"
                  value={githubPat}
                  onChange={(e) => setGithubPat(e.target.value)}
                  placeholder="ghp_... or github_pat_..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSettings(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                onClick={saveKeys}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-xs"
              >
                Save Keys
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Educational Guide Modal */}
      {showGuide && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-zinc-900 p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-100">
                Under the Hood: Function Calling vs. MCP
              </h3>
              <button
                onClick={() => setShowGuide(false)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs text-zinc-300 leading-relaxed">
              <p>
                <strong>1. Does the LLM execute tools?</strong> No! Gemini only reads
                the tool schemas (name, description, parameters) and outputs a
                structured JSON request (<code className="text-amber-300">tool_calls</code>
                ). Your backend executes the tool and sends the result back as a{" "}
                <code className="text-blue-300">ToolMessage</code>.
              </p>
              <p>
                <strong>2. Method 1 — Direct Function Calling:</strong> Tools live
                directly inside your application code (
                <code className="text-emerald-300">src/lib/tools/direct-tools.ts</code>)
                and are bound directly to Gemini via LangGraph.
              </p>
              <p>
                <strong>3. Method 2 — Model Context Protocol (MCP):</strong> Tools live
                on separate <strong>MCP Servers</strong>. Your Next.js/Vercel app acts
                as the <strong>MCP Client</strong>, discovers tools dynamically using
                JSON-RPC <code className="text-cyan-300">tools/list</code>, and invokes
                them via <code className="text-violet-300">tools/call</code>—both on our
                custom <strong>Local MCP Server</strong> (
                <code>/api/mcp/local</code>) and on the{" "}
                <strong>Remote GitHub MCP Server</strong>.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
