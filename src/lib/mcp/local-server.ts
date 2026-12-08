import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import crypto from "crypto";
import { evaluateMathExpression } from "@/lib/tools/direct-tools";

const mcpNotesStore: Array<{ id: number; title: string; content: string; createdAt: string }> = [];

/**
 * Creates a fresh Local MCP Server instance with multiple registered tools.
 * Each tool runs inside the MCP Server boundary, completely decoupled from the LLM/Agent.
 */
export function createLocalMcpServer(): McpServer {
  const server = new McpServer({
    name: "local-xray-mcp-server",
    version: "1.0.0",
  });

  server.tool(
    "mcp_calculator",
    "Evaluate a mathematical expression via the Local MCP Server.",
    {
      expression: z.string().describe("Math expression, e.g. '(120 * 4) / 3'"),
    },
    async ({ expression }) => {
      const result = evaluateMathExpression(expression);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              expression,
              result,
              executedBy: "local-xray-mcp-server (MCP Tool)",
            }),
          },
        ],
      };
    }
  );

  server.tool(
    "mcp_server_diagnostics",
    "Inspect live runtime diagnostics of the Local MCP Server (Node version, platform, memory, uptime).",
    {},
    async () => {
      const mem = process.memoryUsage();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              serverName: "local-xray-mcp-server",
              transport: "Streamable HTTP (/api/mcp/local)",
              nodeVersion: process.version,
              platform: process.platform,
              uptimeSeconds: Math.round(process.uptime()),
              heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
              timestamp: new Date().toISOString(),
            }),
          },
        ],
      };
    }
  );

  server.tool(
    "mcp_hash_generator",
    "Generate a SHA-256 hash and Base64 encoding for any input text.",
    {
      text: z.string().describe("Input string to hash and encode"),
    },
    async ({ text }) => {
      const sha256 = crypto.createHash("sha256").update(text).digest("hex");
      const base64 = Buffer.from(text, "utf-8").toString("base64");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              inputLength: text.length,
              sha256,
              base64,
            }),
          },
        ],
      };
    }
  );

  server.tool(
    "mcp_json_inspector",
    "Validate a JSON string, extract top-level keys, and return formatted JSON.",
    {
      jsonString: z.string().describe("Raw JSON string to validate and inspect"),
    },
    async ({ jsonString }) => {
      try {
        const parsed = JSON.parse(jsonString);
        const keys =
          parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? Object.keys(parsed)
            : [];
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                valid: true,
                type: Array.isArray(parsed) ? "array" : typeof parsed,
                topLevelKeys: keys,
                formatted: JSON.stringify(parsed, null, 2),
              }),
            },
          ],
        };
      } catch (err) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                valid: false,
                error: err instanceof Error ? err.message : "Invalid JSON",
              }),
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    "mcp_notes",
    "Save, list, or clear notes stored inside the Local MCP Server.",
    {
      action: z.enum(["save", "list", "clear"]).describe("Action to perform"),
      title: z.string().optional().describe("Note title (for save)"),
      content: z.string().optional().describe("Note body (for save)"),
    },
    async ({ action, title, content }) => {
      if (action === "list") {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ count: mcpNotesStore.length, notes: mcpNotesStore }),
            },
          ],
        };
      }
      if (action === "clear") {
        mcpNotesStore.length = 0;
        return {
          content: [{ type: "text", text: JSON.stringify({ status: "MCP notes cleared." }) }],
        };
      }
      const note = {
        id: mcpNotesStore.length + 1,
        title: title || `MCP Note #${mcpNotesStore.length + 1}`,
        content: content || "",
        createdAt: new Date().toISOString(),
      };
      mcpNotesStore.push(note);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ status: "Saved to Local MCP Server.", note }),
          },
        ],
      };
    }
  );

  return server;
}
