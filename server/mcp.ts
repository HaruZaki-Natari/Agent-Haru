import { McpServerConfig, McpToolInfo } from '../src/types.js';
import { assertSafeExternalUrl } from './security.js';

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string; data?: unknown };
}

async function sendMcpRpc(
  url: string,
  method: string,
  params: Record<string, unknown>,
  headers: Record<string, string> = {},
  sessionId?: string
): Promise<{ data: JsonRpcResponse; sessionId?: string }> {
  const safeUrl = await assertSafeExternalUrl(url);

  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...headers,
  };
  if (sessionId) {
    reqHeaders['Mcp-Session-Id'] = sessionId;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params,
      }),
      signal: controller.signal,
    });

    const nextSessionId = res.headers.get('mcp-session-id') || sessionId;
    const contentType = res.headers.get('content-type') || '';

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`MCP HTTP ${res.status}: ${errBody.slice(0, 300) || res.statusText}`);
    }

    if (contentType.includes('text/event-stream')) {
      const raw = await res.text();
      const lines = raw.split(/\r?\n/);
      let lastParsed: JsonRpcResponse | null = null;
      for (const line of lines) {
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as JsonRpcResponse;
            if (parsed.result || parsed.error) {
              lastParsed = parsed;
            }
          } catch {
            // ignore non-json SSE line
          }
        }
      }
      if (!lastParsed) {
        throw new Error('MCP SSE response contained no valid JSON-RPC payload.');
      }
      return { data: lastParsed, sessionId: nextSessionId };
    }

    const parsed = (await res.json()) as JsonRpcResponse;
    return { data: parsed, sessionId: nextSessionId };
  } finally {
    clearTimeout(timeout);
  }
}

export function buildMcpHeaders(server: Pick<McpServerConfig, 'authHeader' | 'headers'>): Record<string, string> {
  const out: Record<string, string> = {};
  if (server.headers) {
    for (const [k, v] of Object.entries(server.headers)) {
      if (k && v) out[k] = v;
    }
  }
  if (server.authHeader?.trim()) {
    const val = server.authHeader.trim();
    out['Authorization'] = val.toLowerCase().startsWith('bearer ') || val.includes(' ') ? val : `Bearer ${val}`;
  }
  return out;
}

export async function connectMcpServer(server: McpServerConfig): Promise<{
  serverInfo: McpServerConfig['serverInfo'];
  tools: McpToolInfo[];
  resourcesCount: number;
  promptsCount: number;
  latencyMs: number;
}> {
  const start = Date.now();
  const headers = buildMcpHeaders(server);

  const initRes = await sendMcpRpc(
    server.url,
    'initialize',
    {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'Agent-Haru', version: '0.1.0' },
    },
    headers
  );

  if (initRes.data.error) {
    throw new Error(initRes.data.error.message || 'MCP initialize failed');
  }

  const initResult = initRes.data.result || {};
  const serverInfoRaw = (initResult.serverInfo as Record<string, unknown> | undefined) || {};
  const serverInfo: McpServerConfig['serverInfo'] = {
    name: typeof serverInfoRaw.name === 'string' ? serverInfoRaw.name : server.name,
    version: typeof serverInfoRaw.version === 'string' ? serverInfoRaw.version : undefined,
    protocolVersion: typeof initResult.protocolVersion === 'string' ? initResult.protocolVersion : undefined,
  };

  // Notify initialized (best-effort)
  try {
    await sendMcpRpc(server.url, 'notifications/initialized', {}, headers, initRes.sessionId);
  } catch {
    // Some HTTP MCP servers do not expect notifications/initialized on POST
  }

  const toolsRes = await sendMcpRpc(server.url, 'tools/list', {}, headers, initRes.sessionId);
  if (toolsRes.data.error) {
    throw new Error(toolsRes.data.error.message || 'MCP tools/list failed');
  }

  const rawTools = Array.isArray(toolsRes.data.result?.tools)
    ? (toolsRes.data.result?.tools as Array<Record<string, unknown>>)
    : [];

  const tools: McpToolInfo[] = rawTools
    .filter((t) => typeof t.name === 'string')
    .map((t) => ({
      name: String(t.name),
      description: typeof t.description === 'string' ? t.description : undefined,
      inputSchema:
        t.inputSchema && typeof t.inputSchema === 'object'
          ? (t.inputSchema as Record<string, unknown>)
          : { type: 'object', properties: {} },
    }));

  let resourcesCount = 0;
  let promptsCount = 0;
  try {
    const [rRes, pRes] = await Promise.allSettled([
      sendMcpRpc(server.url, 'resources/list', {}, headers, initRes.sessionId),
      sendMcpRpc(server.url, 'prompts/list', {}, headers, initRes.sessionId),
    ]);
    if (rRes.status === 'fulfilled' && Array.isArray(rRes.value.data.result?.resources)) {
      resourcesCount = rRes.value.data.result.resources.length;
    }
    if (pRes.status === 'fulfilled' && Array.isArray(pRes.value.data.result?.prompts)) {
      promptsCount = pRes.value.data.result.prompts.length;
    }
  } catch {
    // optional capabilities
  }

  return {
    serverInfo,
    tools,
    resourcesCount,
    promptsCount,
    latencyMs: Date.now() - start,
  };
}

export async function callMcpTool(
  server: McpServerConfig,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const headers = buildMcpHeaders(server);
  const res = await sendMcpRpc(
    server.url,
    'tools/call',
    {
      name: toolName,
      arguments: args,
    },
    headers
  );

  if (res.data.error) {
    throw new Error(res.data.error.message || `MCP tool ${toolName} returned an error`);
  }

  return res.data.result ?? {};
}
