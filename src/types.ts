export type ProviderType =
  | 'gemini_builtin'
  | 'gemini_custom'
  | 'openai_compatible'
  | 'anthropic'
  | 'custom_http';

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export interface ProviderConfig {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  model: string;
  apiKey?: string;
  customHeaders?: Record<string, string>;
  thinkingLevel?: ThinkingLevel;
  temperature?: number;
  maxTokens?: number;
  enableGoogleSearch?: boolean;
  enableUrlContext?: boolean;
  timeoutMs?: number;
  fallbackProviderId?: string;
  isDefault?: boolean;
  lastBenchmark?: {
    ok: boolean;
    ttftMs: number;
    totalMs: number;
    testedAt: string;
    error?: string;
  };
}

export interface ToolParameterSchema {
  type: 'object';
  properties: Record<
    string,
    {
      type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
      description: string;
      enum?: string[];
    }
  >;
  required?: string[];
}

export interface PluginDefinition {
  id: string;
  name: string;
  description: string;
  category: string;
  enabled: boolean;
  mode: 'builtin' | 'webhook' | 'javascript';
  parameters: ToolParameterSchema;
  webhook?: {
    url: string;
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    headers?: Record<string, string>;
    bodyTemplate?: string;
  };
  jsCode?: string;
  isPreset?: boolean;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  authHeader?: string;
  headers?: Record<string, string>;
  enabled: boolean;
  status: 'disconnected' | 'connected' | 'error';
  lastError?: string;
  serverInfo?: {
    name?: string;
    version?: string;
    protocolVersion?: string;
  };
  tools: McpToolInfo[];
  resourcesCount?: number;
  promptsCount?: number;
  latencyMs?: number;
}

export interface GithubWorkspaceConfig {
  repo: string;
  branch: string;
  token?: string;
  autoAttachTools: boolean;
}

export interface AgentProfile {
  id: string;
  name: string;
  role: string;
  systemInstruction: string;
  providerId: string;
  enabledPluginIds: string[];
  enabledMcpIds: string[];
  turboMode: boolean;
  parallelTools: boolean;
  maxSteps: number;
}

export interface ToolExecutionTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  ok?: boolean;
  durationMs?: number;
  status: 'running' | 'completed' | 'error';
}

export interface CitationItem {
  url: string;
  title?: string;
}

export interface ChatAttachment {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  mimeType: string;
  size: number;
  dataBase64: string;
  textPreview?: string;
}

export interface RunMetrics {
  providerName: string;
  model: string;
  ttftMs: number;
  totalMs: number;
  toolCount: number;
  stepsCount: number;
  fallbackUsed?: boolean;
  promptTokens?: number;
  outputTokens?: number;
  contextMessagesUsed?: number;
  memoryDigestActive?: boolean;
}

export interface CompareBranch {
  providerId: string;
  providerName: string;
  model: string;
  content: string;
  thought?: string;
  toolTraces?: ToolExecutionTrace[];
  citations?: CitationItem[];
  metrics?: RunMetrics;
  error?: string;
  isStreaming?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
  thought?: string;
  toolTraces?: ToolExecutionTrace[];
  citations?: CitationItem[];
  metrics?: RunMetrics;
  compareBranches?: CompareBranch[];
  createdAt: string;
  error?: string;
  stopped?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  agentId: string;
  providerId?: string;
  thinkingLevel?: ThinkingLevel;
  webSearchEnabled?: boolean;
  urlContextEnabled?: boolean;
  temperature?: number;
  responseFormat?: 'text' | 'json';
  pinnedFacts?: string[];
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  mimeType: string;
  size: number;
  content: string;
  chunks: string[];
  enabled: boolean;
  createdAt: string;
}

export interface WorkflowStep {
  id: string;
  title: string;
  agentId: string;
  promptTemplate: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  createdAt: string;
}

export interface RemoteWorkstationConfig {
  enabled: boolean;
  name: string;
  bridgeUrl: string;
  token?: string;
  lastStatus?: 'connected' | 'disconnected' | 'error';
  lastCheckedAt?: string;
  lastError?: string;
}

export interface RemoteTaskItem {
  id: string;
  runId: string;
  title: string;
  environment: 'cloud' | 'workstation';
  agentName: string;
  model: string;
  status: 'running' | 'waiting_approval' | 'completed' | 'failed' | 'stopped';
  output: string;
  thought?: string;
  toolTraces: ToolExecutionTrace[];
  pendingApproval?: {
    runId: string;
    callId: string;
    toolName: string;
    args: Record<string, unknown>;
  };
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRunRequest {
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: ChatAttachment[];
  }>;
  agent: AgentProfile;
  provider: ProviderConfig;
  fallbackProvider?: ProviderConfig;
  plugins: PluginDefinition[];
  mcpServers: McpServerConfig[];
  github?: GithubWorkspaceConfig;
  kvMemory?: Record<string, string>;
  knowledgeDocs?: Array<{
    id: string;
    title: string;
    chunks: string[];
  }>;
  remoteWorkstation?: RemoteWorkstationConfig;
  chatOptions?: {
    thinkingLevel?: ThinkingLevel;
    webSearchEnabled?: boolean;
    urlContextEnabled?: boolean;
    temperature?: number;
    maxTokens?: number;
    responseFormat?: 'text' | 'json';
    pinnedFacts?: string[];
    requireApproval?: boolean;
  };
}

export interface AppStudioFile {
  path: string;
  language: string;
  content: string;
}

export interface AppStudioProject {
  id: string;
  name: string;
  description: string;
  files: AppStudioFile[];
  history: Array<{
    id: string;
    prompt: string;
    summary: string;
    createdAt: string;
  }>;
  updatedAt: string;
}
