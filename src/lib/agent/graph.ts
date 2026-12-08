import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import { StructuredToolInterface } from "@langchain/core/tools";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { AgentMode, ToolMetadata, XRayEvent, XRayPhase } from "@/lib/types";

const AgentState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: (x, y) => x.concat(y),
    default: () => [],
  }),
});

export interface RunAgentOptions {
  mode: AgentMode;
  geminiApiKey: string;
  userMessage: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  tools: StructuredToolInterface[];
  toolMetadata: ToolMetadata[];
  onEvent: (event: XRayEvent) => void;
}

export async function runAgentWithXRay(opts: RunAgentOptions): Promise<{
  answer: string;
  toolsUsed: string[];
}> {
  let stepCounter = 0;
  const toolsUsed: string[] = [];

  const emit = (
    phase: XRayPhase,
    title: string,
    summary: string,
    data?: unknown,
    durationMs?: number
  ) => {
    stepCounter += 1;
    opts.onEvent({
      id: `evt-${stepCounter}-${Date.now()}`,
      step: stepCounter,
      timestamp: new Date().toISOString(),
      phase,
      title,
      summary,
      durationMs,
      data,
    });
  };

  const modelName = "gemini-2.5-flash";
  const llm = new ChatGoogleGenerativeAI({
    model: modelName,
    apiKey: opts.geminiApiKey,
    temperature: 0.2,
  });

  const llmWithTools = opts.tools.length > 0 ? llm.bindTools(opts.tools) : llm;

  emit(
    "setup",
    opts.mode === "function_calling"
      ? "Method 1: Direct Function Calling Bound"
      : "Method 2: MCP Tools Bound to Gemini",
    `Bound ${opts.tools.length} tool schema(s) to ${modelName}. The LLM now sees these tool definitions in its API context.`,
    {
      mode: opts.mode,
      model: modelName,
      toolCount: opts.tools.length,
      tools: opts.toolMetadata.map((t) => ({
        name: t.name,
        source: t.source,
        description: t.description,
        schema: t.schema,
      })),
    }
  );

  const toolByName = new Map<string, StructuredToolInterface>();
  for (const t of opts.tools) {
    toolByName.set(t.name, t);
  }

  let iteration = 0;

  const agentNode = async (state: typeof AgentState.State) => {
    iteration += 1;
    const reqStart = Date.now();

    emit(
      "llm_request",
      `LangGraph [agent] Node — Iteration #${iteration}`,
      `Sending ${state.messages.length} message(s) + ${opts.tools.length} tool schema(s) to ${modelName}.`,
      {
        iteration,
        messageCount: state.messages.length,
        lastMessageType: state.messages[state.messages.length - 1]?.getType(),
        lastMessagePreview: String(
          state.messages[state.messages.length - 1]?.content ?? ""
        ).slice(0, 300),
      }
    );

    const response = await llmWithTools.invoke(state.messages);
    const durationMs = Date.now() - reqStart;

    const toolCalls = response.tool_calls ?? [];
    if (toolCalls.length > 0) {
      emit(
        "llm_decision",
        `Gemini Decision: Call ${toolCalls.length} Tool(s)`,
        `Instead of a final text answer, Gemini returned structured tool_calls: ${toolCalls
          .map((tc) => tc.name)
          .join(", ")}.`,
        {
          decision: "CALL_TOOLS",
          tool_calls: toolCalls,
          responseMetadata: response.response_metadata,
        },
        durationMs
      );
    } else {
      emit(
        "final_answer",
        "Gemini Decision: Final Answer",
        `No more tool calls needed. Gemini synthesized the final response in ${durationMs}ms.`,
        {
          decision: "FINAL_ANSWER",
          answerPreview:
            typeof response.content === "string"
              ? response.content.slice(0, 400)
              : JSON.stringify(response.content).slice(0, 400),
          usageMetadata: response.usage_metadata,
        },
        durationMs
      );
    }

    return { messages: [response] };
  };

  const toolsNode = async (state: typeof AgentState.State) => {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
    const toolCalls = lastMessage.tool_calls ?? [];
    const toolMessages: ToolMessage[] = [];

    for (const tc of toolCalls) {
      const targetTool = toolByName.get(tc.name);
      toolsUsed.push(tc.name);

      if (!targetTool) {
        const errText = `Tool '${tc.name}' was requested by the LLM but is not registered.`;
        emit("error", `Missing Tool: ${tc.name}`, errText, { toolCall: tc });
        toolMessages.push(
          new ToolMessage({
            tool_call_id: tc.id ?? tc.name,
            name: tc.name,
            content: errText,
          })
        );
        continue;
      }

      const execStart = Date.now();
      let outputStr = "";
      try {
        const rawResult = await targetTool.invoke(tc.args);
        outputStr =
          typeof rawResult === "string" ? rawResult : JSON.stringify(rawResult);
      } catch (err) {
        outputStr = JSON.stringify({
          error: err instanceof Error ? err.message : String(err),
        });
      }
      const execDuration = Date.now() - execStart;

      if (opts.mode === "function_calling") {
        emit(
          "tool_execution",
          `Direct Execution → ${tc.name}`,
          `Backend invoked local function '${tc.name}' directly in ${execDuration}ms.`,
          {
            toolName: tc.name,
            arguments: tc.args,
            rawOutput: outputStr,
          },
          execDuration
        );
      }

      const tm = new ToolMessage({
        tool_call_id: tc.id ?? tc.name,
        name: tc.name,
        content: outputStr,
      });

      emit(
        "tool_feedback",
        `LangGraph [tools] → ToolMessage (${tc.name})`,
        `Wrapped tool output into a ToolMessage and appended it to LangGraph state for Gemini's next turn.`,
        {
          tool_call_id: tm.tool_call_id,
          name: tm.name,
          content: outputStr,
        }
      );

      toolMessages.push(tm);
    }

    return { messages: toolMessages };
  };

  const shouldContinue = (state: typeof AgentState.State) => {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
    if (lastMessage.tool_calls && lastMessage.tool_calls.length > 0) {
      return "tools";
    }
    return END;
  };

  const workflow = new StateGraph(AgentState)
    .addNode("agent", agentNode)
    .addNode("tools", toolsNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      [END]: END,
    })
    .addEdge("tools", "agent");

  const app = workflow.compile();

  const systemPrompt = new SystemMessage(
    `You are an educational AI Agent demonstrating how ${
      opts.mode === "function_calling"
        ? "Direct Function Calling"
        : "Model Context Protocol (MCP)"
    } works.
When a user's request can be answered more accurately using one of your available tools, ALWAYS call the appropriate tool(s) instead of guessing.
After receiving tool results, explain clearly and concisely.`
  );

  const historyMessages: BaseMessage[] = (opts.history ?? []).map((m) =>
    m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content)
  );

  const finalState = await app.invoke({
    messages: [systemPrompt, ...historyMessages, new HumanMessage(opts.userMessage)],
  });

  const last = finalState.messages[finalState.messages.length - 1];
  const answer =
    typeof last.content === "string"
      ? last.content
      : Array.isArray(last.content)
      ? last.content
          .map((part) =>
            typeof part === "string"
              ? part
              : "text" in part
              ? String(part.text)
              : JSON.stringify(part)
          )
          .join("\n")
      : JSON.stringify(last.content);

  return { answer, toolsUsed };
}
