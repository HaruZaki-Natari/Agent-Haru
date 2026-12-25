import React, { useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Globe,
  Loader2,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import { PLUGIN_GALLERY_PRESETS } from '../data/defaults';
import { McpServerConfig, PluginDefinition } from '../types';

interface PluginsMcpViewProps {
  plugins: PluginDefinition[];
  onSavePlugins: (plugins: PluginDefinition[]) => void;
  onBindPluginToActiveAgent: (pluginId: string) => void;
  mcpServers: McpServerConfig[];
  onSaveMcpServers: (servers: McpServerConfig[]) => void;
  onBindMcpToActiveAgent: (mcpId: string) => void;
}

export const PluginsMcpView: React.FC<PluginsMcpViewProps> = ({
  plugins,
  onSavePlugins,
  onBindPluginToActiveAgent,
  mcpServers,
  onSaveMcpServers,
  onBindMcpToActiveAgent,
}) => {
  const [subTab, setSubTab] = useState<'installed' | 'gallery' | 'builder' | 'mcp'>('installed');

  // Tool tester state
  const [testingPluginId, setTestingPluginId] = useState<string | null>(null);
  const [testArgsJson, setTestArgsJson] = useState<string>('{}');
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    durationMs?: number;
    output?: unknown;
    error?: string;
  } | null>(null);
  const [isRunningTest, setIsRunningTest] = useState(false);

  // Custom Plugin Builder state
  const [newName, setNewName] = useState('custom_api_lookup');
  const [newDesc, setNewDesc] = useState('Fetch JSON data from an external REST endpoint');
  const [newCategory, setNewCategory] = useState('Custom');
  const [newMode, setNewMode] = useState<'webhook' | 'javascript'>('webhook');
  const [newWebhookUrl, setNewWebhookUrl] = useState('https://api.github.com/repos/{{owner}}/{{repo}}');
  const [newWebhookMethod, setNewWebhookMethod] = useState<'GET' | 'POST'>('GET');
  const [newJsCode, setNewJsCode] = useState(
    'const text = String(args.input || "");\nreturn { length: text.length, upper: text.toUpperCase() };'
  );
  const [newParamsJson, setNewParamsJson] = useState(
    JSON.stringify(
      {
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          repo: { type: 'string', description: 'Repository name' },
        },
        required: ['owner', 'repo'],
      },
      null,
      2
    )
  );
  const [builderMessage, setBuilderMessage] = useState<string | null>(null);

  // MCP form state
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpAuth, setMcpAuth] = useState('');
  const [connectingMcpId, setConnectingMcpId] = useState<string | null>(null);
  const [mcpToolCallResult, setMcpToolCallResult] = useState<Record<string, string>>({});

  const togglePlugin = (id: string) => {
    onSavePlugins(
      plugins.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const deletePlugin = (id: string) => {
    onSavePlugins(plugins.filter((p) => p.id !== id));
    if (testingPluginId === id) setTestingPluginId(null);
  };

  const openTester = (plugin: PluginDefinition) => {
    setTestingPluginId(plugin.id);
    setTestResult(null);
    const sample: Record<string, unknown> = {};
    for (const [k, prop] of Object.entries(plugin.parameters.properties || {})) {
      if (prop.type === 'number' || prop.type === 'integer') sample[k] = 13.75;
      else if (prop.type === 'array') sample[k] = [10, 20, 30, 40];
      else if (prop.enum && prop.enum.length > 0) sample[k] = prop.enum[0];
      else sample[k] = k === 'query' ? 'Model Context Protocol' : k === 'url' ? 'https://example.com' : '';
    }
    setTestArgsJson(JSON.stringify(sample, null, 2));
  };

  const runPluginTest = async (plugin: PluginDefinition) => {
    setIsRunningTest(true);
    setTestResult(null);
    try {
      const parsedArgs = JSON.parse(testArgsJson || '{}');
      const res = await fetch('/api/tools/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plugin, args: parsedArgs }),
      });
      const data = await res.json();
      setTestResult(data);
    } catch (err) {
      setTestResult({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid JSON arguments',
      });
    } finally {
      setIsRunningTest(false);
    }
  };

  const installPreset = (preset: PluginDefinition) => {
    const exists = plugins.some((p) => p.name === preset.name);
    if (exists) return;
    const id = `plugin_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    onSavePlugins([...plugins, { ...preset, id, enabled: true }]);
    onBindPluginToActiveAgent(id);
  };

  const createCustomPlugin = (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderMessage(null);
    const cleanName = newName.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    if (!cleanName) {
      setBuilderMessage('Plugin function name is required.');
      return;
    }
    let parsedParams;
    try {
      parsedParams = JSON.parse(newParamsJson);
    } catch {
      setBuilderMessage('Parameters must be valid JSON Schema.');
      return;
    }
    const id = `custom_${Date.now()}`;
    const created: PluginDefinition = {
      id,
      name: cleanName,
      description: newDesc.trim() || cleanName,
      category: newCategory.trim() || 'Custom',
      enabled: true,
      mode: newMode,
      parameters: parsedParams,
      ...(newMode === 'webhook'
        ? { webhook: { url: newWebhookUrl.trim(), method: newWebhookMethod } }
        : { jsCode: newJsCode }),
    };
    onSavePlugins([...plugins, created]);
    onBindPluginToActiveAgent(id);
    setBuilderMessage(`Created plugin "${cleanName}" and bound to active agent.`);
    setSubTab('installed');
  };

  const connectMcp = async (server: McpServerConfig) => {
    setConnectingMcpId(server.id);
    try {
      const res = await fetch('/api/mcp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ server }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Connection failed');
      }
      onSaveMcpServers(
        mcpServers.map((s) =>
          s.id === server.id
            ? {
                ...s,
                status: 'connected',
                lastError: undefined,
                serverInfo: data.serverInfo,
                tools: data.tools || [],
                resourcesCount: data.resourcesCount || 0,
                promptsCount: data.promptsCount || 0,
                latencyMs: data.latencyMs,
              }
            : s
        )
      );
      onBindMcpToActiveAgent(server.id);
    } catch (err) {
      onSaveMcpServers(
        mcpServers.map((s) =>
          s.id === server.id
            ? {
                ...s,
                status: 'error',
                lastError: err instanceof Error ? err.message : 'Failed to connect',
              }
            : s
        )
      );
    } finally {
      setConnectingMcpId(null);
    }
  };

  const addMcpServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcpUrl.trim()) return;
    const id = `mcp_${Date.now()}`;
    const newSrv: McpServerConfig = {
      id,
      name: mcpName.trim() || new URL(mcpUrl.trim()).hostname,
      url: mcpUrl.trim(),
      authHeader: mcpAuth.trim() || undefined,
      enabled: true,
      status: 'disconnected',
      tools: [],
    };
    const nextList = [...mcpServers, newSrv];
    onSaveMcpServers(nextList);
    setMcpName('');
    setMcpUrl('');
    setMcpAuth('');

    // Auto-connect immediately
    setConnectingMcpId(id);
    try {
      const res = await fetch('/api/mcp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ server: newSrv }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Connection failed');
      onSaveMcpServers(
        nextList.map((s) =>
          s.id === id
            ? {
                ...s,
                status: 'connected',
                serverInfo: data.serverInfo,
                tools: data.tools || [],
                resourcesCount: data.resourcesCount || 0,
                promptsCount: data.promptsCount || 0,
                latencyMs: data.latencyMs,
              }
            : s
        )
      );
      onBindMcpToActiveAgent(id);
    } catch (err) {
      onSaveMcpServers(
        nextList.map((s) =>
          s.id === id
            ? {
                ...s,
                status: 'error',
                lastError: err instanceof Error ? err.message : 'Connection failed',
              }
            : s
        )
      );
    } finally {
      setConnectingMcpId(null);
    }
  };

  const testMcpTool = async (server: McpServerConfig, toolName: string) => {
    const key = `${server.id}:${toolName}`;
    setMcpToolCallResult((p) => ({ ...p, [key]: 'Calling...' }));
    try {
      const res = await fetch('/api/mcp/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ server, toolName, args: {} }),
      });
      const data = await res.json();
      setMcpToolCallResult((p) => ({
        ...p,
        [key]: JSON.stringify(data, null, 2),
      }));
    } catch (err) {
      setMcpToolCallResult((p) => ({
        ...p,
        [key]: err instanceof Error ? err.message : 'Call failed',
      }));
    }
  };

  const testingPlugin = plugins.find((p) => p.id === testingPluginId) || null;

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Plugins, Tools & MCP Connectors
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Manage built-in real-time tools, install live API plugins, author custom Webhook or JS sandbox plugins, and connect remote MCP servers.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start">
            {(
              [
                ['installed', `Tools (${plugins.length})`],
                ['gallery', 'Marketplace'],
                ['builder', 'Create Plugin'],
                ['mcp', `MCP (${mcpServers.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  subTab === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-tab 1: Installed Tools + Live Tool Tester */}
        {subTab === 'installed' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-2.5">
              {plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {plugin.name}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {plugin.mode} · {plugin.category}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {plugin.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openTester(plugin)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Test
                    </button>
                    <input
                      type="checkbox"
                      checked={plugin.enabled}
                      onChange={() => togglePlugin(plugin.id)}
                      className="rounded border-slate-300 text-blue-600 cursor-pointer"
                      title="Enable globally"
                    />
                    {plugin.mode !== 'builtin' && (
                      <button
                        type="button"
                        onClick={() => deletePlugin(plugin.id)}
                        className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                        title="Remove plugin"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Wrench className="w-4 h-4 text-blue-500" />
                Live Tool Executor
              </div>
              {!testingPlugin ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select <strong>Test</strong> on any tool to execute it live against the backend runtime and inspect the output.
                </p>
              ) : (
                <>
                  <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                    {testingPlugin.name}
                  </div>
                  <textarea
                    rows={5}
                    value={testArgsJson}
                    onChange={(e) => setTestArgsJson(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => runPluginTest(testingPlugin)}
                    disabled={isRunningTest}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                  >
                    {isRunningTest ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Execute Now
                  </button>
                  {testResult && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D14] p-3 text-xs font-mono space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className={testResult.ok ? 'text-emerald-500' : 'text-red-500'}>
                          {testResult.ok ? 'Success' : 'Error'}
                        </span>
                        {testResult.durationMs !== undefined && (
                          <span className="text-slate-500">{testResult.durationMs}ms</span>
                        )}
                      </div>
                      <pre className="overflow-x-auto max-h-64 text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        {JSON.stringify(testResult.ok ? testResult.output : testResult.error, null, 2)}
                      </pre>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Sub-tab 2: Plugin Marketplace */}
        {subTab === 'gallery' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {PLUGIN_GALLERY_PRESETS.map((preset) => {
              const installed = plugins.some((p) => p.name === preset.name);
              return (
                <div
                  key={preset.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {preset.category} · {preset.mode}
                    </div>
                    <h3 className="mt-1 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {preset.name}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {preset.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={installed}
                    onClick={() => installPreset(preset)}
                    className={`w-full rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      installed
                        ? 'border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 cursor-default'
                        : 'bg-blue-600 text-white hover:bg-blue-500'
                    }`}
                  >
                    {installed ? 'Installed & Active' : 'Install Plugin'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Sub-tab 3: Create Custom Plugin */}
        {subTab === 'builder' && (
          <form
            onSubmit={createCustomPlugin}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-6 space-y-4 max-w-3xl"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Custom Plugin Builder
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Function Name
                </label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Category
                </label>
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Execution Engine
                </label>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as 'webhook' | 'javascript')}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="webhook">HTTP Webhook / REST API</option>
                  <option value="javascript">Sandboxed JavaScript (Node VM)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Tool Description (used by AI to decide when to call this tool)
              </label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {newMode === 'webhook' ? (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Method
                  </label>
                  <select
                    value={newWebhookMethod}
                    onChange={(e) => setNewWebhookMethod(e.target.value as 'GET' | 'POST')}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    URL Template (use {'{{param}}'} placeholders)
                  </label>
                  <input
                    type="text"
                    value={newWebhookUrl}
                    onChange={(e) => setNewWebhookUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  <Code2 className="w-3.5 h-3.5" />
                  JavaScript Handler Body (receives `args`, must `return` a value)
                </label>
                <textarea
                  rows={5}
                  value={newJsCode}
                  onChange={(e) => setNewJsCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                JSON Schema Parameters
              </label>
              <textarea
                rows={7}
                value={newParamsJson}
                onChange={(e) => setNewParamsJson(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            {builderMessage && (
              <div className="text-xs text-blue-600 dark:text-blue-400">{builderMessage}</div>
            )}

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Save & Bind Plugin
            </button>
          </form>
        )}

        {/* Sub-tab 4: MCP Connectors */}
        {subTab === 'mcp' && (
          <div className="space-y-6">
            <form
              onSubmit={addMcpServer}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-5 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Plug className="w-4 h-4 text-blue-500" />
                Connect Remote MCP Server (Streamable HTTP / JSON-RPC 2.0)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                  placeholder="Server Name (e.g. Docs MCP)"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="url"
                  required
                  value={mcpUrl}
                  onChange={(e) => setMcpUrl(e.target.value)}
                  placeholder="https://mcp.example.com/mcp"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  value={mcpAuth}
                  onChange={(e) => setMcpAuth(e.target.value)}
                  placeholder="Optional Bearer Token"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                Connect & Discover Tools
              </button>
            </form>

            {mcpServers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No MCP servers connected yet. Enter any Streamable HTTP / JSON-RPC MCP endpoint above to discover and bind its tools directly into Agent Haru.
              </div>
            ) : (
              <div className="space-y-4">
                {mcpServers.map((srv) => (
                  <div
                    key={srv.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          {srv.status === 'connected' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          ) : srv.status === 'error' ? (
                            <XCircle className="w-4 h-4 text-red-500" />
                          ) : (
                            <Plug className="w-4 h-4 text-slate-400" />
                          )}
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {srv.name}
                          </h3>
                          <span className="text-xs font-mono text-slate-500">
                            · {srv.tools.length} tools
                            {srv.latencyMs ? ` · ${srv.latencyMs}ms` : ''}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs font-mono text-slate-500">
                          {srv.url}
                        </div>
                        {srv.lastError && (
                          <div className="mt-1 text-xs text-red-500">{srv.lastError}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => connectMcp(srv)}
                          disabled={connectingMcpId === srv.id}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              connectingMcpId === srv.id ? 'animate-spin' : ''
                            }`}
                          />
                          Sync
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveMcpServers(mcpServers.filter((x) => x.id !== srv.id))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {srv.tools.length > 0 && (
                      <div className="border-t border-slate-200 dark:border-slate-800 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {srv.tools.map((tool) => {
                          const callKey = `${srv.id}:${tool.name}`;
                          return (
                            <div
                              key={tool.name}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {tool.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => testMcpTool(srv, tool.name)}
                                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                                >
                                  Test Call
                                </button>
                              </div>
                              {tool.description && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                                  {tool.description}
                                </p>
                              )}
                              {mcpToolCallResult[callKey] && (
                                <pre className="rounded bg-black/30 p-2 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-32">
                                  {mcpToolCallResult[callKey]}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
