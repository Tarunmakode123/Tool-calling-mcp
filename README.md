# AI Agent = LLM + Tools (Function Calling & MCP X-Ray Explorer)

An interactive, full-stack educational application built with **Next.js**, **LangGraph.js**, **Google Gemini**, and **Model Context Protocol (MCP)** to **visualize and inspect what happens under the hood** when an AI agent uses tools.

Instead of treating tool calling as a black box, the **Backend X-Ray Inspector** streams every internal step in real time:
- Tool schemas bound to Gemini
- Gemini's raw structured `tool_calls` decision
- Direct function execution vs. **MCP JSON-RPC (`tools/list`, `tools/call`)**
- LangGraph `ToolMessage` feedback loop
- Final synthesized answer

---

## Architecture: Function Calling vs. MCP

### Method 1: Direct Function Calling
Tools live **inside** your backend code (`src/lib/tools/direct-tools.ts`) and are bound directly to Gemini via LangGraph (`llm.bindTools(directTools)`).

```text
User Prompt ─▶ LangGraph [agent] (Gemini) ─▶ returns tool_calls JSON
                     ▲                              │
                     │                              ▼
               ToolMessage ◀──────────── LangGraph [tools] (Direct JS call)
```

### Method 2: Model Context Protocol (MCP)
Your Next.js/Vercel app acts as an **MCP Client** (`src/lib/mcp/mcp-client.ts`) connecting to external **MCP Servers**:
- **Local MCP Server** (`/api/mcp/local` via Streamable HTTP — works both locally and on Vercel serverless!)
- **Remote MCP Server** (**GitHub MCP Server** at `https://api.githubcopilot.com/mcp/` via PAT)

```text
User Prompt ─▶ LangGraph [agent] (Gemini)
                     ▲          │
                     │          ▼
               ToolMessage ◀── MCP Client ──JSON-RPC──▶ Local MCP Server (/api/mcp/local)
                                          └─JSON-RPC──▶ Remote GitHub MCP Server
```

---

## Quick Start (Local Development)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and add your keys:
   ```bash
   GEMINI_API_KEY=your_free_gemini_api_key
   GITHUB_PAT=your_github_pat_optional
   ```
   *(Or paste them directly in the **API Keys** modal inside the UI.)*

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Deploying to Vercel & Pushing to GitHub

1. Push this repo to GitHub:
   ```bash
   git add .
   git commit -m "Initial commit: Tool Calling & MCP X-Ray Explorer"
   git push -u origin main
   ```
2. Import the repository in **Vercel** and add `GEMINI_API_KEY` (and optionally `GITHUB_PAT`) in **Project Settings → Environment Variables**.
3. Deploy!
