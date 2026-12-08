import { NextRequest } from "next/server";
import { toJsonSchema } from "@langchain/core/utils/json_schema";
import { directTools } from "@/lib/tools/direct-tools";
import { connectMcpServers } from "@/lib/mcp/mcp-client";
import { runAgentWithXRay } from "@/lib/agent/graph";
import { AgentRequestPayload, ToolMetadata, XRayEvent } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function safeSchemaToJson(schema: unknown): unknown {
  try {
    return toJsonSchema(schema as Parameters<typeof toJsonSchema>[0]);
  } catch {
    return schema;
  }
}

export async function POST(req: NextRequest) {
  let body: AgentRequestPayload;
  try {
    body = (await req.json()) as AgentRequestPayload;
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Invalid JSON request body" },
      { status: 400 }
    );
  }

  const geminiApiKey = body.apiKeys?.geminiApiKey || process.env.GEMINI_API_KEY;

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendSse = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      let mcpCleanup: (() => Promise<void>) | undefined;
      let stepSeq = 0;

      const emitXRay = (evt: Omit<XRayEvent, "id" | "step" | "timestamp"> | XRayEvent) => {
        if ("id" in evt && "step" in evt) {
          stepSeq = Math.max(stepSeq, evt.step);
          sendSse("xray", evt);
          return;
        }
        stepSeq += 1;
        sendSse("xray", {
          id: `mcp-${stepSeq}-${Date.now()}`,
          step: stepSeq,
          timestamp: new Date().toISOString(),
          ...evt,
        });
      };

      try {
        if (!geminiApiKey || geminiApiKey === "your_gemini_api_key_here") {
          sendSse("error", {
            message:
              "GEMINI_API_KEY is missing. Add it to .env.local or paste your free Google AI Studio key in Settings.",
          });
          controller.close();
          return;
        }

        let tools = [] as typeof directTools;
        let toolMetadata: ToolMetadata[] = [];

        if (body.mode === "function_calling") {
          tools = directTools;
          toolMetadata = directTools.map((t) => ({
            name: t.name,
            description: t.description,
            source: "direct",
            schema: safeSchemaToJson(t.schema),
          }));
        } else {
          const origin = req.nextUrl.origin;
          const enableLocal = body.enabledSources?.localMcp ?? true;
          const enableGithub = body.enabledSources?.githubMcp ?? true;

          const mcpResult = await connectMcpServers({
            origin,
            enableLocal,
            enableGithub,
            githubPat: body.apiKeys?.githubPat,
            onTrace: (trace) => emitXRay(trace),
          });

          tools = mcpResult.tools as unknown as typeof directTools;
          toolMetadata = mcpResult.metadata;
          mcpCleanup = mcpResult.cleanup;
        }

        const result = await runAgentWithXRay({
          mode: body.mode,
          geminiApiKey,
          userMessage: body.message,
          history: body.history,
          tools,
          toolMetadata,
          onEvent: (evt) => {
            stepSeq += 1;
            sendSse("xray", { ...evt, step: stepSeq });
          },
        });

        sendSse("done", result);
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown backend error";
        emitXRay({
          phase: "error",
          title: "Agent Execution Error",
          summary: message,
          data: { error: String(err) },
        });
        sendSse("error", { message });
      } finally {
        if (mcpCleanup) {
          await mcpCleanup();
        }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
