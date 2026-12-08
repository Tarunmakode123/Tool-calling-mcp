export type AgentMode = "function_calling" | "mcp";

export type XRayPhase =
  | "setup"
  | "mcp_handshake"
  | "llm_request"
  | "llm_decision"
  | "tool_execution"
  | "mcp_rpc"
  | "tool_feedback"
  | "final_answer"
  | "error";

export interface XRayEvent {
  id: string;
  step: number;
  timestamp: string;
  phase: XRayPhase;
  title: string;
  summary: string;
  durationMs?: number;
  data?: unknown;
}

export interface ToolMetadata {
  name: string;
  description: string;
  source: "direct" | "mcp_local" | "mcp_github";
  schema?: unknown;
}

export interface AgentRequestPayload {
  message: string;
  mode: AgentMode;
  enabledSources?: {
    localMcp?: boolean;
    githubMcp?: boolean;
  };
  history?: Array<{
    role: "user" | "assistant";
    content: string;
  }>;
  apiKeys?: {
    geminiApiKey?: string;
    githubPat?: string;
  };
}
