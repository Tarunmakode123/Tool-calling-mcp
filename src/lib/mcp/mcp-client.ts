import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { ToolMetadata } from "@/lib/types";

export interface McpTraceCallback {
  (event: {
    phase: "mcp_handshake" | "mcp_rpc" | "error";
    title: string;
    summary: string;
    durationMs?: number;
    data?: unknown;
  }): void;
}

export interface McpConnectionResult {
  tools: DynamicStructuredTool[];
  metadata: ToolMetadata[];
  cleanup: () => Promise<void>;
}

interface McpToolDef {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

async function connectSingleMcpServer(opts: {
  serverLabel: string;
  source: "mcp_local" | "mcp_github";
  url: string;
  headers?: Record<string, string>;
  onTrace: McpTraceCallback;
}): Promise<{
  client: Client;
  tools: DynamicStructuredTool[];
  metadata: ToolMetadata[];
}> {
  const start = Date.now();
  const client = new Client({
    name: "tool-calling-xray-client",
    version: "1.0.0",
  });

  const transport = new StreamableHTTPClientTransport(new URL(opts.url), {
    requestInit: opts.headers ? { headers: opts.headers } : undefined,
  });

  await client.connect(transport);
  const listResult = await client.listTools();
  const durationMs = Date.now() - start;

  const rawTools = (listResult.tools ?? []) as McpToolDef[];

  opts.onTrace({
    phase: "mcp_handshake",
    title: `MCP Handshake: ${opts.serverLabel}`,
    summary: `Connected to ${opts.url} and discovered ${rawTools.length} tools via JSON-RPC tools/list.`,
    durationMs,
    data: {
      serverUrl: opts.url,
      protocol: "MCP (JSON-RPC 2.0 over Streamable HTTP)",
      discoveredTools: rawTools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    },
  });

  const metadata: ToolMetadata[] = rawTools.map((t) => ({
    name: t.name,
    description: t.description ?? "",
    source: opts.source,
    schema: t.inputSchema,
  }));

  const langchainTools = rawTools.map((mcpTool) => {
    const schemaObj =
      mcpTool.inputSchema && typeof mcpTool.inputSchema === "object"
        ? mcpTool.inputSchema
        : { type: "object", properties: {} };

    return new DynamicStructuredTool({
      name: mcpTool.name,
      description:
        mcpTool.description || `MCP tool '${mcpTool.name}' from ${opts.serverLabel}`,
      schema: schemaObj as Record<string, unknown>,
      func: async (args: Record<string, unknown>) => {
        const rpcStart = Date.now();
        const rpcRequest = {
          jsonrpc: "2.0",
          method: "tools/call",
          params: {
            name: mcpTool.name,
            arguments: args,
          },
        };

        const result = await client.callTool({
          name: mcpTool.name,
          arguments: args,
        });

        const rpcDuration = Date.now() - rpcStart;

        opts.onTrace({
          phase: "mcp_rpc",
          title: `MCP RPC → ${mcpTool.name}`,
          summary: `MCP Client sent JSON-RPC tools/call to ${opts.serverLabel} (${rpcDuration}ms).`,
          durationMs: rpcDuration,
          data: {
            targetServer: opts.serverLabel,
            serverUrl: opts.url,
            request: rpcRequest,
            response: result,
          },
        });

        if (Array.isArray(result.content)) {
          return result.content
            .map((c) => {
              if (c && typeof c === "object" && "text" in c) {
                return String((c as { text: unknown }).text);
              }
              return JSON.stringify(c);
            })
            .join("\n");
        }
        return JSON.stringify(result);
      },
    });
  });

  return { client, tools: langchainTools, metadata };
}

export async function connectMcpServers(opts: {
  origin: string;
  enableLocal: boolean;
  enableGithub: boolean;
  githubPat?: string;
  onTrace: McpTraceCallback;
}): Promise<McpConnectionResult> {
  const clients: Client[] = [];
  const allTools: DynamicStructuredTool[] = [];
  const allMetadata: ToolMetadata[] = [];

  if (opts.enableLocal) {
    try {
      const localUrl = `${opts.origin}/api/mcp/local`;
      const localRes = await connectSingleMcpServer({
        serverLabel: "Local MCP Server",
        source: "mcp_local",
        url: localUrl,
        onTrace: opts.onTrace,
      });
      clients.push(localRes.client);
      allTools.push(...localRes.tools);
      allMetadata.push(...localRes.metadata);
    } catch (err) {
      opts.onTrace({
        phase: "error",
        title: "Local MCP Connection Failed",
        summary: err instanceof Error ? err.message : "Failed to connect to Local MCP Server.",
        data: { error: String(err) },
      });
    }
  }

  if (opts.enableGithub) {
    const pat = opts.githubPat || process.env.GITHUB_PAT;
    const githubUrl = process.env.GITHUB_MCP_URL || "https://api.githubcopilot.com/mcp/";

    if (!pat || pat === "your_github_pat_here") {
      opts.onTrace({
        phase: "mcp_handshake",
        title: "Remote GitHub MCP Skipped (No PAT)",
        summary:
          "GITHUB_PAT is not configured. Add it in .env.local or the Settings panel to connect to GitHub's Remote MCP Server.",
        data: {
          serverUrl: githubUrl,
          hint: "Create a GitHub Personal Access Token with read-only repo access.",
        },
      });
    } else {
      try {
        const ghRes = await connectSingleMcpServer({
          serverLabel: "Remote GitHub MCP Server",
          source: "mcp_github",
          url: githubUrl,
          headers: {
            Authorization: `Bearer ${pat}`,
          },
          onTrace: opts.onTrace,
        });
        clients.push(ghRes.client);
        allTools.push(...ghRes.tools);
        allMetadata.push(...ghRes.metadata);
      } catch (err) {
        opts.onTrace({
          phase: "error",
          title: "Remote GitHub MCP Connection Failed",
          summary:
            err instanceof Error
              ? err.message
              : "Failed to connect to Remote GitHub MCP Server.",
          data: { serverUrl: githubUrl, error: String(err) },
        });
      }
    }
  }

  return {
    tools: allTools,
    metadata: allMetadata,
    cleanup: async () => {
      await Promise.allSettled(clients.map((c) => c.close()));
    },
  };
}
