import crypto from 'node:crypto';
import vm from 'node:vm';
import {
  GithubWorkspaceConfig,
  McpServerConfig,
  PluginDefinition,
  RemoteWorkstationConfig,
} from '../src/types.js';
import { callMcpTool } from './mcp.js';
import { callWorkstationBridge } from './remote.js';
import { assertSafeExternalUrl, parseGithubRepoSlug } from './security.js';

export interface UnifiedToolSpec {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  source: 'builtin' | 'webhook' | 'javascript' | 'mcp' | 'github' | 'remote';
  plugin?: PluginDefinition;
  mcpServer?: McpServerConfig;
  mcpToolName?: string;
}

export interface ToolRuntimeContext {
  runId?: string;
  requireApproval?: boolean;
  github?: GithubWorkspaceConfig;
  remoteWorkstation?: RemoteWorkstationConfig;
  kvMemory?: Record<string, string>;
  onMemoryChange?: (memory: Record<string, string>) => void;
  knowledgeDocs?: Array<{
    id: string;
    title: string;
    chunks: string[];
  }>;
}

const GITHUB_HEADERS = (token?: string): Record<string, string> => {
  const h: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Agent-Haru-Studio',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const effectiveToken = token?.trim() || process.env.GITHUB_TOKEN?.trim();
  if (effectiveToken) {
    h['Authorization'] = `Bearer ${effectiveToken}`;
  }
  return h;
};

export async function executeGithubAction(
  action: string,
  params: Record<string, unknown>,
  config?: GithubWorkspaceConfig
): Promise<unknown> {
  const repoInput = String(params.repo || config?.repo || 'HaruZaki-Natari/Agent-Haru');
  const { owner, name } = parseGithubRepoSlug(repoInput);
  const branch = String(params.branch || config?.branch || 'main');
  const headers = GITHUB_HEADERS(config?.token);

  const ghFetch = async (endpoint: string, init?: RequestInit) => {
    const res = await fetch(`https://api.github.com${endpoint}`, {
      ...init,
      headers: { ...headers, ...(init?.headers || {}) },
    });
    const text = await res.text();
    let json: unknown = text;
    try {
      json = JSON.parse(text);
    } catch {
      // keep raw
    }
    if (!res.ok) {
      const msg =
        typeof json === 'object' && json !== null && 'message' in json
          ? String((json as { message: unknown }).message)
          : res.statusText;
      throw new Error(`GitHub API ${res.status}: ${msg}`);
    }
    return json;
  };

  switch (action) {
    case 'repo_info': {
      const repo = (await ghFetch(`/repos/${owner}/${name}`)) as Record<string, unknown>;
      return {
        full_name: repo.full_name,
        description: repo.description,
        default_branch: repo.default_branch,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        open_issues: repo.open_issues_count,
        language: repo.language,
        updated_at: repo.updated_at,
        html_url: repo.html_url,
      };
    }
    case 'list_files': {
      const subPath = String(params.path || '').replace(/^\/+/, '');
      const ref = encodeURIComponent(branch);
      const data = await ghFetch(
        `/repos/${owner}/${name}/contents/${subPath ? subPath.split('/').map(encodeURIComponent).join('/') : ''}?ref=${ref}`
      );
      if (Array.isArray(data)) {
        return data.map((item: Record<string, unknown>) => ({
          name: item.name,
          path: item.path,
          type: item.type,
          size: item.size,
          sha: item.sha,
        }));
      }
      return data;
    }
    case 'read_file': {
      const filePath = String(params.path || '').replace(/^\/+/, '');
      if (!filePath) throw new Error('File path is required.');
      const ref = encodeURIComponent(branch);
      const data = (await ghFetch(
        `/repos/${owner}/${name}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`
      )) as Record<string, unknown>;
      let decoded = '';
      if (typeof data.content === 'string' && data.encoding === 'base64') {
        decoded = Buffer.from(data.content, 'base64').toString('utf-8');
      }
      return {
        path: data.path,
        size: data.size,
        sha: data.sha,
        content: decoded.slice(0, 24000),
        truncated: decoded.length > 24000,
      };
    }
    case 'list_commits': {
      const perPage = Math.min(Number(params.limit) || 10, 30);
      const data = (await ghFetch(
        `/repos/${owner}/${name}/commits?sha=${encodeURIComponent(branch)}&per_page=${perPage}`
      )) as Array<Record<string, unknown>>;
      return data.map((c) => {
        const commit = (c.commit as Record<string, unknown>) || {};
        const author = (commit.author as Record<string, unknown>) || {};
        return {
          sha: String(c.sha || '').slice(0, 7),
          message: commit.message,
          author: author.name,
          date: author.date,
          url: c.html_url,
        };
      });
    }
    case 'list_issues': {
      const state = String(params.state || 'open');
      const data = (await ghFetch(
        `/repos/${owner}/${name}/issues?state=${encodeURIComponent(state)}&per_page=15`
      )) as Array<Record<string, unknown>>;
      return data.map((issue) => ({
        number: issue.number,
        title: issue.title,
        state: issue.state,
        is_pr: Boolean(issue.pull_request),
        user: (issue.user as Record<string, unknown> | undefined)?.login,
        created_at: issue.created_at,
        url: issue.html_url,
      }));
    }
    case 'search_code': {
      const query = String(params.query || '').trim();
      if (!query) throw new Error('Search query is required.');
      const data = (await ghFetch(
        `/search/code?q=${encodeURIComponent(`${query} repo:${owner}/${name}`)}&per_page=10`
      )) as Record<string, unknown>;
      const items = Array.isArray(data.items) ? (data.items as Array<Record<string, unknown>>) : [];
      return {
        total_count: data.total_count,
        items: items.map((it) => ({
          name: it.name,
          path: it.path,
          url: it.html_url,
        })),
      };
    }
    case 'create_issue': {
      if (!config?.token?.trim() && !process.env.GITHUB_TOKEN?.trim()) {
        throw new Error('Creating a GitHub issue requires a GitHub Personal Access Token configured in the GitHub panel.');
      }
      const title = String(params.title || '').trim();
      const body = String(params.body || '');
      if (!title) throw new Error('Issue title is required.');
      return await ghFetch(`/repos/${owner}/${name}/issues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body }),
      });
    }
    default:
      throw new Error(`Unknown GitHub action: ${action}`);
  }
}

function runSandboxedJs(code: string, args: Record<string, unknown>): unknown {
  const logs: string[] = [];
  const sandbox = {
    args,
    Math,
    JSON,
    Date,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Map,
    Set,
    console: {
      log: (...items: unknown[]) => logs.push(items.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')),
      warn: (...items: unknown[]) => logs.push(`[warn] ${items.map(String).join(' ')}`),
      error: (...items: unknown[]) => logs.push(`[error] ${items.map(String).join(' ')}`),
    },
  };

  const context = vm.createContext(sandbox);
  const wrapped = `
    (function(args) {
      "use strict";
      ${code}
    })(args);
  `;
  const script = new vm.Script(wrapped);
  const result = script.runInContext(context, { timeout: 1500 });
  return {
    result: result === undefined ? null : result,
    logs,
  };
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function executeBuiltinTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolRuntimeContext
): Promise<unknown> {
  switch (name) {
    case 'web_fetch': {
      const safeUrl = await assertSafeExternalUrl(String(args.url || ''));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const res = await fetch(safeUrl.toString(), {
          headers: { 'User-Agent': 'Agent-Haru-Bot/1.0' },
          signal: controller.signal,
        });
        const contentType = res.headers.get('content-type') || '';
        const raw = await res.text();
        const text = contentType.includes('html') ? stripHtmlToText(raw) : raw;
        return {
          url: safeUrl.toString(),
          status: res.status,
          contentType,
          content: text.slice(0, 14000),
          truncated: text.length > 14000,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    case 'web_search': {
      const query = String(args.query || '').trim();
      if (!query) throw new Error('Search query is required.');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
        const res = await fetch(ddgUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; AgentHaru/1.0)',
            Accept: 'text/html',
          },
          signal: controller.signal,
        });
        const html = await res.text();
        const results: Array<{ title: string; url: string; snippet: string }> = [];
        const linkRegex = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
        const links = [...html.matchAll(linkRegex)];
        const snippets = [...html.matchAll(snippetRegex)];
        for (let i = 0; i < Math.min(links.length, 6); i++) {
          let href = links[i][1];
          if (href.includes('uddg=')) {
            const m = href.match(/uddg=([^&]+)/);
            if (m) href = decodeURIComponent(m[1]);
          }
          results.push({
            title: stripHtmlToText(links[i][2]),
            url: href,
            snippet: snippets[i] ? stripHtmlToText(snippets[i][1]) : '',
          });
        }
        return { query, count: results.length, results };
      } finally {
        clearTimeout(timer);
      }
    }

    case 'http_request': {
      const safeUrl = await assertSafeExternalUrl(String(args.url || ''));
      const method = String(args.method || 'GET').toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        throw new Error(`Unsupported HTTP method: ${method}`);
      }
      const reqHeaders: Record<string, string> = {
        'User-Agent': 'Agent-Haru/1.0',
      };
      if (args.headers && typeof args.headers === 'object') {
        for (const [k, v] of Object.entries(args.headers as Record<string, unknown>)) {
          if (typeof v === 'string') reqHeaders[k] = v;
        }
      }
      const init: RequestInit = { method, headers: reqHeaders };
      if (args.body !== undefined && method !== 'GET') {
        if (typeof args.body === 'string') {
          init.body = args.body;
        } else {
          init.body = JSON.stringify(args.body);
          if (!reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
        }
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch(safeUrl.toString(), { ...init, signal: controller.signal });
        const text = await res.text();
        let parsed: unknown = text.slice(0, 12000);
        try {
          parsed = JSON.parse(text);
        } catch {
          // keep text
        }
        return { status: res.status, ok: res.ok, body: parsed };
      } finally {
        clearTimeout(timer);
      }
    }

    case 'code_sandbox': {
      const code = String(args.code || '').trim();
      if (!code) throw new Error('JavaScript code is required.');
      return runSandboxedJs(code, (args.input as Record<string, unknown>) || {});
    }

    case 'datetime_now': {
      const tz = typeof args.timezone === 'string' && args.timezone.trim() ? args.timezone.trim() : 'Asia/Bangkok';
      const now = new Date();
      let formatted = now.toISOString();
      try {
        formatted = new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'full',
          timeStyle: 'long',
          timeZone: tz,
        }).format(now);
      } catch {
        // fallback ISO
      }
      return {
        iso: now.toISOString(),
        unixMs: now.getTime(),
        timezone: tz,
        formatted,
      };
    }

    case 'workspace_memory': {
      const op = String(args.operation || 'list');
      const memory = ctx.kvMemory || {};
      if (op === 'list') return { keys: Object.keys(memory), memory };
      const key = String(args.key || '').trim();
      if (!key) throw new Error('Memory key is required.');
      if (op === 'get') return { key, value: memory[key] ?? null };
      if (op === 'set') {
        memory[key] = String(args.value ?? '');
        ctx.onMemoryChange?.({ ...memory });
        return { saved: true, key, value: memory[key] };
      }
      if (op === 'delete') {
        delete memory[key];
        ctx.onMemoryChange?.({ ...memory });
        return { deleted: true, key };
      }
      throw new Error(`Unsupported memory operation: ${op}`);
    }

    case 'knowledge_search': {
      const query = String(args.query || '').trim();
      if (!query) throw new Error('Knowledge search query is required.');
      const topK = Math.min(Math.max(Number(args.topK) || 5, 1), 12);
      const docs = ctx.knowledgeDocs || [];
      if (docs.length === 0) {
        return {
          query,
          matches: [],
          note: 'No active Knowledge Base documents are currently enabled.',
        };
      }

      const terms = query
        .toLowerCase()
        .split(/[\s,.;:!?/\\()[\]{}"'`]+/)
        .filter((t) => t.length >= 2);
      const fullQueryLower = query.toLowerCase();

      const scored: Array<{ docTitle: string; chunkIndex: number; score: number; text: string }> = [];
      for (const doc of docs) {
        const titleLower = doc.title.toLowerCase();
        doc.chunks.forEach((chunk, chunkIndex) => {
          const lower = chunk.toLowerCase();
          let score = 0;
          if (lower.includes(fullQueryLower)) score += 10;
          if (titleLower.includes(fullQueryLower)) score += 6;
          for (const term of terms) {
            let idx = 0;
            let hits = 0;
            while ((idx = lower.indexOf(term, idx)) !== -1 && hits < 5) {
              hits++;
              idx += term.length;
            }
            if (hits > 0) score += 2 + hits;
            if (titleLower.includes(term)) score += 2;
          }
          if (score > 0 || terms.length === 0) {
            scored.push({
              docTitle: doc.title,
              chunkIndex,
              score: score || 1,
              text: chunk.slice(0, 1400),
            });
          }
        });
      }

      scored.sort((a, b) => b.score - a.score);
      return {
        query,
        totalDocsSearched: docs.length,
        matches: scored.slice(0, topK),
      };
    }

    case 'data_transform': {
      const op = String(args.operation || '');
      const input = String(args.input ?? '');
      switch (op) {
        case 'sha256':
          return {
            operation: op,
            hash: crypto.createHash('sha256').update(input, 'utf8').digest('hex'),
          };
        case 'base64_encode':
          return {
            operation: op,
            output: Buffer.from(input, 'utf8').toString('base64'),
          };
        case 'base64_decode':
          return {
            operation: op,
            output: Buffer.from(input, 'base64').toString('utf8'),
          };
        case 'csv_to_json': {
          const lines = input
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length === 0) return { rows: [] };
          const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
          const rows = lines.slice(1, 201).map((line) => {
            const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
            const obj: Record<string, string> = {};
            headers.forEach((h, i) => {
              obj[h || `col_${i}`] = cols[i] ?? '';
            });
            return obj;
          });
          return { headers, count: rows.length, rows };
        }
        case 'regex_extract': {
          const pattern = String(args.pattern || '');
          if (!pattern) throw new Error('Regex pattern is required.');
          const re = new RegExp(pattern, 'g');
          const matches: string[] = [];
          let m: RegExpExecArray | null;
          while ((m = re.exec(input)) !== null && matches.length < 100) {
            matches.push(m[0]);
            if (m[0] === '') re.lastIndex++;
          }
          return { pattern, count: matches.length, matches };
        }
        default:
          throw new Error(`Unsupported data_transform operation: ${op}`);
      }
    }

    default:
      throw new Error(`Unknown built-in tool: ${name}`);
  }
}

function interpolateTemplate(template: string, args: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
    const val = args[key];
    return val === undefined ? '' : typeof val === 'string' ? val : JSON.stringify(val);
  });
}

export function buildUnifiedToolList(
  plugins: PluginDefinition[],
  mcpServers: McpServerConfig[],
  enabledPluginIds: string[],
  enabledMcpIds: string[],
  github?: GithubWorkspaceConfig,
  remoteWorkstation?: RemoteWorkstationConfig
): UnifiedToolSpec[] {
  const specs: UnifiedToolSpec[] = [];
  const enabledPluginSet = new Set(enabledPluginIds);
  const enabledMcpSet = new Set(enabledMcpIds);

  for (const plugin of plugins) {
    if (!plugin.enabled || !enabledPluginSet.has(plugin.id)) continue;
    specs.push({
      name: plugin.name,
      description: plugin.description,
      parameters: plugin.parameters,
      source: plugin.mode,
      plugin,
    });
  }

  if (github?.autoAttachTools && github.repo.trim()) {
    specs.push(
      {
        name: 'github_repo_inspect',
        description: `Inspect GitHub repository (${github.repo}) info, directory tree, commits, or issues.`,
        parameters: {
          type: 'object',
          properties: {
            action: {
              type: 'string',
              description: 'Action: repo_info, list_files, read_file, list_commits, list_issues, search_code',
              enum: ['repo_info', 'list_files', 'read_file', 'list_commits', 'list_issues', 'search_code'],
            },
            path: { type: 'string', description: 'Optional file or directory path in the repo.' },
            query: { type: 'string', description: 'Search query when action is search_code.' },
            repo: { type: 'string', description: 'Optional owner/repo override.' },
          },
          required: ['action'],
        },
        source: 'github',
      }
    );
  }

  if (remoteWorkstation?.enabled && remoteWorkstation.bridgeUrl?.trim()) {
    specs.push(
      {
        name: 'remote_exec',
        description: `Execute a shell command on the user's paired remote workstation (${remoteWorkstation.name}).`,
        parameters: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'Terminal command to run on the paired workstation.' },
            cwd: { type: 'string', description: 'Optional relative working directory.' },
          },
          required: ['command'],
        },
        source: 'remote',
      },
      {
        name: 'remote_files',
        description: `List, read, or write files on the user's paired remote workstation (${remoteWorkstation.name}).`,
        parameters: {
          type: 'object',
          properties: {
            operation: { type: 'string', description: 'Operation', enum: ['list', 'read', 'write'] },
            path: { type: 'string', description: 'Relative file or directory path' },
            content: { type: 'string', description: 'File text content (for write operation)' },
          },
          required: ['operation'],
        },
        source: 'remote',
      }
    );
  }

  for (const server of mcpServers) {
    if (!server.enabled || !enabledMcpSet.has(server.id)) continue;
    for (const tool of server.tools) {
      const safeServerKey = server.id.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 16);
      const safeToolKey = tool.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
      const rawSchema = (tool.inputSchema || {}) as Record<string, unknown>;
      specs.push({
        name: `mcp_${safeServerKey}_${safeToolKey}`,
        description: `[MCP: ${server.name}] ${tool.description || tool.name}`,
        parameters: {
          type: 'object',
          properties: (rawSchema.properties as Record<string, unknown>) || {},
          required: Array.isArray(rawSchema.required) ? (rawSchema.required as string[]) : undefined,
        },
        source: 'mcp',
        mcpServer: server,
        mcpToolName: tool.name,
      });
    }
  }

  return specs;
}

export async function executeUnifiedTool(
  toolName: string,
  args: Record<string, unknown>,
  toolSpecs: UnifiedToolSpec[],
  ctx: ToolRuntimeContext
): Promise<unknown> {
  const spec = toolSpecs.find((t) => t.name === toolName);
  if (!spec) {
    throw new Error(`Tool "${toolName}" is not enabled or not found.`);
  }

  if (spec.source === 'builtin') {
    return executeBuiltinTool(spec.name, args, ctx);
  }

  if (spec.source === 'github') {
    return executeGithubAction(String(args.action || 'repo_info'), args, ctx.github);
  }

  if (spec.source === 'remote') {
    if (spec.name === 'remote_exec') {
      return callWorkstationBridge(ctx.remoteWorkstation, 'exec', {
        command: String(args.command || ''),
        cwd: args.cwd ? String(args.cwd) : undefined,
      });
    }
    const op = String(args.operation || 'list');
    const actionMap = {
      list: 'list_files',
      read: 'read_file',
      write: 'write_file',
    } as const;
    const bridgeAction = actionMap[op as keyof typeof actionMap] || 'list_files';
    return callWorkstationBridge(ctx.remoteWorkstation, bridgeAction, {
      path: String(args.path || ''),
      content: args.content !== undefined ? String(args.content) : undefined,
    });
  }

  if (spec.source === 'mcp' && spec.mcpServer && spec.mcpToolName) {
    return callMcpTool(spec.mcpServer, spec.mcpToolName, args);
  }

  if (spec.source === 'javascript' && spec.plugin?.jsCode) {
    return runSandboxedJs(spec.plugin.jsCode, args);
  }

  if (spec.source === 'webhook' && spec.plugin?.webhook) {
    const wh = spec.plugin.webhook;
    const interpolatedUrl = interpolateTemplate(wh.url, args);
    const safeUrl = await assertSafeExternalUrl(interpolatedUrl);
    const headers: Record<string, string> = {
      'User-Agent': 'Agent-Haru-Plugin/1.0',
      ...(wh.headers || {}),
    };
    const init: RequestInit = { method: wh.method || 'GET', headers };
    if (wh.method !== 'GET') {
      if (wh.bodyTemplate?.trim()) {
        init.body = interpolateTemplate(wh.bodyTemplate, args);
      } else {
        init.body = JSON.stringify(args);
      }
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(safeUrl.toString(), { ...init, signal: controller.signal });
      const txt = await res.text();
      try {
        return { status: res.status, data: JSON.parse(txt) };
      } catch {
        return { status: res.status, data: txt.slice(0, 12000) };
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(`Unsupported tool execution mode for "${toolName}".`);
}
