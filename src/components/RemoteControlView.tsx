import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Bell,
  CheckCircle2,
  Cloud,
  Download,
  Laptop,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AgentProfile,
  GithubWorkspaceConfig,
  KnowledgeDoc,
  McpServerConfig,
  PluginDefinition,
  ProviderConfig,
  RemoteTaskItem,
  RemoteWorkstationConfig,
} from '../types';
import { CodeBlockRenderer } from './CodeBlockRenderer';
import { CustomDropdown } from './CustomDropdown';

interface RemoteControlViewProps {
  workstation: RemoteWorkstationConfig;
  onSaveWorkstation: (cfg: RemoteWorkstationConfig) => void;
  agents: AgentProfile[];
  providers: ProviderConfig[];
  plugins: PluginDefinition[];
  mcpServers: McpServerConfig[];
  github: GithubWorkspaceConfig;
  kvMemory: Record<string, string>;
  knowledgeDocs: KnowledgeDoc[];
  onOpenResultInChat: (title: string, content: string) => void;
}

function generateSecureToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildBridgeScript(): string {
  return `#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);
const args = process.argv.slice(2);
const getArg = (flag, fallback) => {
  const i = args.indexOf(flag);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};

const PORT = Number(getArg('--port', process.env.PORT || 3847));
const ROOT = path.resolve(getArg('--root', process.cwd()));
const TOKEN = getArg('--token', process.env.HARU_BRIDGE_TOKEN || '');

if (!TOKEN || TOKEN.length < 16) {
  console.error('Error: Provide a strong pairing token with --token <min-16-chars>');
  process.exit(1);
}

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeResolve(relPath = '') {
  const resolved = path.resolve(ROOT, String(relPath).replace(/^\\/+/, ''));
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) {
    throw new Error('Path traversal outside workspace root is blocked.');
  }
  return resolved;
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST' || req.url !== '/haru-bridge') {
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!timingSafeMatch(bearer, TOKEN)) {
    res.writeHead(401);
    res.end(JSON.stringify({ error: 'Unauthorized bridge token' }));
    return;
  }

  let bodyRaw = '';
  for await (const chunk of req) {
    bodyRaw += chunk;
    if (bodyRaw.length > 2_000_000) break;
  }

  try {
    const body = JSON.parse(bodyRaw || '{}');
    const action = body.action;

    if (action === 'status') {
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, hostname: process.env.HOSTNAME || 'workstation', root: ROOT, node: process.version, platform: process.platform }));
      return;
    }

    if (action === 'list_files') {
      const target = safeResolve(body.path || '');
      const entries = await fs.readdir(target, { withFileTypes: true });
      res.writeHead(200);
      res.end(JSON.stringify({
        path: path.relative(ROOT, target) || '.',
        entries: entries.slice(0, 200).map((e) => ({ name: e.name, type: e.isDirectory() ? 'dir' : 'file' })),
      }));
      return;
    }

    if (action === 'read_file') {
      const target = safeResolve(body.path || '');
      const content = await fs.readFile(target, 'utf8');
      res.writeHead(200);
      res.end(JSON.stringify({ path: path.relative(ROOT, target), content: content.slice(0, 32000), truncated: content.length > 32000 }));
      return;
    }

    if (action === 'write_file') {
      const target = safeResolve(body.path || '');
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, String(body.content ?? ''), 'utf8');
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, path: path.relative(ROOT, target) }));
      return;
    }

    if (action === 'exec') {
      const cmd = String(body.command || '').trim();
      if (!cmd) throw new Error('Command is required.');
      const cwd = body.cwd ? safeResolve(body.cwd) : ROOT;
      const out = await execAsync(cmd, { cwd, timeout: 20000, maxBuffer: 1024 * 512 });
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, stdout: out.stdout.slice(0, 16000), stderr: out.stderr.slice(0, 8000) }));
      return;
    }

    res.writeHead(400);
    res.end(JSON.stringify({ error: 'Unknown action: ' + action }));
  } catch (err) {
    res.writeHead(400);
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`Agent Haru Remote Bridge listening on http://127.0.0.1:\${PORT} (root: \${ROOT})\`);
  console.log('Expose securely with: cloudflared tunnel --url http://127.0.0.1:' + PORT);
});
`;
}

export const RemoteControlView: React.FC<RemoteControlViewProps> = ({
  workstation,
  onSaveWorkstation,
  agents,
  providers,
  plugins,
  mcpServers,
  github,
  kvMemory,
  knowledgeDocs,
  onOpenResultInChat,
}) => {
  const [environment, setEnvironment] = useState<'cloud' | 'workstation'>(
    workstation.enabled ? 'workstation' : 'cloud'
  );
  const [selectedAgentId, setSelectedAgentId] = useState<string>(agents[0]?.id || '');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [requireApproval, setRequireApproval] = useState(true);
  const [tasks, setTasks] = useState<RemoteTaskItem[]>([]);
  const [launching, setLaunching] = useState(false);
  const [testingBridge, setTestingBridge] = useState(false);
  const [approvalNote, setApprovalNote] = useState('');
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const prevStatusRef = useRef<Record<string, string>>({});

  const fetchTasks = async () => {
    try {
      const res = await fetch('/api/remote/tasks');
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean; tasks: RemoteTaskItem[] };
      if (!Array.isArray(data.tasks)) return;

      for (const t of data.tasks) {
        const prev = prevStatusRef.current[t.id];
        if (prev && prev !== t.status && notifPermission === 'granted') {
          if (t.status === 'waiting_approval') {
            new Notification('Agent Haru · Approval Needed', {
              body: `${t.title}: wants to run ${t.pendingApproval?.toolName || 'tool'}`,
            });
          } else if (t.status === 'completed') {
            new Notification('Agent Haru · Remote Task Done', {
              body: t.title,
            });
          }
        }
        prevStatusRef.current[t.id] = t.status;
      }

      setTasks(data.tasks);
    } catch {
      // ignore transient poll error
    }
  };

  useEffect(() => {
    fetchTasks();
    const timer = setInterval(fetchTasks, 2000);
    return () => clearInterval(timer);
  }, [notifPermission]);

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
  };

  const launchRemoteTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskPrompt.trim() || launching) return;
    setLaunching(true);
    try {
      const agent = agents.find((a) => a.id === selectedAgentId) || agents[0];
      const provider =
        providers.find((p) => p.id === agent.providerId) || providers[0];
      const activeDocs = knowledgeDocs
        .filter((d) => d.enabled)
        .map((d) => ({ id: d.id, title: d.title, chunks: d.chunks }));

      const res = await fetch('/api/remote/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: taskPrompt.trim().slice(0, 64),
          environment,
          payload: {
            messages: [{ role: 'user', content: taskPrompt.trim() }],
            agent,
            provider,
            plugins,
            mcpServers,
            github,
            kvMemory,
            knowledgeDocs: activeDocs,
            remoteWorkstation:
              environment === 'workstation' ? workstation : undefined,
            chatOptions: {
              requireApproval,
            },
          },
        }),
      });
      if (res.ok) {
        setTaskPrompt('');
        await fetchTasks();
      }
    } finally {
      setLaunching(false);
    }
  };

  const handleResolveApproval = async (
    runId: string,
    callId: string,
    approved: boolean
  ) => {
    await fetch('/api/agent/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId,
        callId,
        approved,
        note: approvalNote.trim() || undefined,
      }),
    });
    setApprovalNote('');
    await fetchTasks();
  };

  const testWorkstationConnection = async () => {
    setTestingBridge(true);
    try {
      const res = await fetch('/api/remote/bridge/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: { ...workstation, enabled: true } }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onSaveWorkstation({
          ...workstation,
          enabled: true,
          lastStatus: 'connected',
          lastCheckedAt: new Date().toISOString(),
          lastError: undefined,
        });
      } else {
        onSaveWorkstation({
          ...workstation,
          lastStatus: 'error',
          lastCheckedAt: new Date().toISOString(),
          lastError: data.error || 'Connection failed',
        });
      }
    } catch (err) {
      onSaveWorkstation({
        ...workstation,
        lastStatus: 'error',
        lastCheckedAt: new Date().toISOString(),
        lastError: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setTestingBridge(false);
    }
  };

  const downloadBridgeScript = () => {
    const token = workstation.token?.trim() || generateSecureToken();
    if (!workstation.token?.trim()) {
      onSaveWorkstation({ ...workstation, token });
    }
    const blob = new Blob([buildBridgeScript()], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'haru-remote-bridge.mjs';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Bar + Notification Permission */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Terminal className="w-5 h-5 text-blue-500" />
              Remote Mission Control
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Launch background Cloud Agent tasks or pair your desktop workstation over HTTPS to run terminal commands & edit files from your phone with One-Tap Approvals.
            </p>
          </div>
          {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={requestNotifications}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-amber-500" />
              Enable Task Alerts
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Environment & Workstation Pairing */}
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Execution Environment
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEnvironment('cloud')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    environment === 'cloud'
                      ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5" />
                  Cloud Agent
                </button>
                <button
                  type="button"
                  onClick={() => setEnvironment('workstation')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    environment === 'workstation'
                      ? 'border-emerald-600 bg-emerald-600/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Laptop className="w-3.5 h-3.5" />
                  My PC Bridge
                </button>
              </div>
            </div>

            {/* Paired Workstation Bridge Config */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Workstation Bridge Setup
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={workstation.enabled}
                    onChange={(e) =>
                      onSaveWorkstation({ ...workstation, enabled: e.target.checked })
                    }
                    className="rounded border-slate-300 text-blue-600"
                  />
                  Attach to Chat
                </label>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Run <code className="font-mono">haru-remote-bridge.mjs</code> on your computer, expose it via Cloudflare Tunnel / Tailscale, and paste the HTTPS URL below.
              </p>

              <div className="space-y-2">
                <input
                  type="text"
                  value={workstation.name}
                  onChange={(e) =>
                    onSaveWorkstation({ ...workstation, name: e.target.value })
                  }
                  placeholder="Workstation name (e.g. Home PC)"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="url"
                  value={workstation.bridgeUrl}
                  onChange={(e) =>
                    onSaveWorkstation({ ...workstation, bridgeUrl: e.target.value })
                  }
                  placeholder="https://your-tunnel.trycloudflare.com"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <div className="flex gap-1.5">
                  <input
                    type="password"
                    value={workstation.token || ''}
                    onChange={(e) =>
                      onSaveWorkstation({ ...workstation, token: e.target.value })
                    }
                    placeholder="Pairing Bearer Token"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onSaveWorkstation({ ...workstation, token: generateSecureToken() })
                    }
                    title="Generate random token"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Gen
                  </button>
                </div>
              </div>

              {workstation.lastError && (
                <div className="text-[11px] text-red-500 break-words">
                  {workstation.lastError}
                </div>
              )}
              {workstation.lastStatus === 'connected' && !workstation.lastError && (
                <div className="text-[11px] text-emerald-500 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Connected & ready for remote_exec / remote_files
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={downloadBridgeScript}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Bridge (.mjs)
                </button>
                <button
                  type="button"
                  onClick={testWorkstationConnection}
                  disabled={testingBridge || !workstation.bridgeUrl.trim()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {testingBridge ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Test Pair
                </button>
              </div>
            </div>
          </div>

          {/* Right 2 Columns: Remote Task Launcher & Live Approval Queue */}
          <div className="lg:col-span-2 space-y-4">
            <form
              onSubmit={launchRemoteTask}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Launch Background Remote Task
                </span>
                <div className="flex items-center gap-3">
                  <CustomDropdown
                    value={selectedAgentId}
                    options={agents.map((a) => ({ value: a.id, label: a.name }))}
                    onChange={setSelectedAgentId}
                    searchable={false}
                    triggerClassName="py-1 px-2.5 text-xs"
                  />
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireApproval}
                      onChange={(e) => setRequireApproval(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    Approve Actions
                  </label>
                </div>
              </div>

              <textarea
                rows={3}
                value={taskPrompt}
                onChange={(e) => setTaskPrompt(e.target.value)}
                placeholder={
                  environment === 'workstation'
                    ? 'Ask the Agent to inspect files, run tests, or execute commands on your paired PC...'
                    : 'Assign an autonomous cloud task (e.g. Audit GitHub repo, research topic, build interactive HTML app)...'
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-slate-500">
                  Target: {environment === 'workstation' ? workstation.name : 'Cloud Agent Runner'}
                </span>
                <button
                  type="submit"
                  disabled={!taskPrompt.trim() || launching}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run in Background
                </button>
              </div>
            </form>

            {/* Task Queue Header */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mission Control Queue ({tasks.length})
              </span>
              {tasks.some(
                (t) => t.status !== 'running' && t.status !== 'waiting_approval'
              ) && (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/remote/tasks/completed', { method: 'DELETE' });
                    await fetchTasks();
                  }}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Finished
                </button>
              )}
            </div>

            {tasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
                No background remote tasks yet. Launch one above to monitor live progress and one-tap approvals.
              </div>
            ) : (
              <div className="space-y-3">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {task.status === 'running' ? (
                          <Loader2 className="w-4 h-4 animate-spin text-blue-500 shrink-0" />
                        ) : task.status === 'waiting_approval' ? (
                          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                        ) : task.status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {task.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] font-mono">
                        <span className="text-slate-500">
                          {task.environment === 'workstation' ? 'PC' : 'Cloud'} · {task.model}
                        </span>
                        {(task.status === 'running' ||
                          task.status === 'waiting_approval') && (
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch(`/api/remote/tasks/${task.id}/stop`, {
                                method: 'POST',
                              });
                              await fetchTasks();
                            }}
                            className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-1 text-white hover:bg-red-500 cursor-pointer"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            Stop
                          </button>
                        )}
                        {task.status === 'completed' && task.output && (
                          <button
                            type="button"
                            onClick={() => onOpenResultInChat(task.title, task.output)}
                            className="rounded border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Open in Chat
                          </button>
                        )}
                      </div>
                    </div>

                    {/* One-Tap Approval Gate Banner */}
                    {task.status === 'waiting_approval' && task.pendingApproval && (
                      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2.5">
                        <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                          Approval Required: <code className="font-mono">{task.pendingApproval.toolName}</code>
                        </div>
                        <pre className="rounded bg-slate-950 p-2.5 text-[11px] font-mono text-slate-200 overflow-x-auto max-h-32">
                          {JSON.stringify(task.pendingApproval.args, null, 2)}
                        </pre>
                        <input
                          type="text"
                          value={approvalNote}
                          onChange={(e) => setApprovalNote(e.target.value)}
                          placeholder="Optional steering note or rejection reason..."
                          className="w-full rounded border border-amber-500/30 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleResolveApproval(
                                task.pendingApproval!.runId,
                                task.pendingApproval!.callId,
                                true
                              )
                            }
                            className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                          >
                            Approve & Run
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleResolveApproval(
                                task.pendingApproval!.runId,
                                task.pendingApproval!.callId,
                                false
                              )
                            }
                            className="flex-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {task.toolTraces.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-500">
                        {task.toolTraces.map((tr) => (
                          <span
                            key={tr.id}
                            className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5"
                          >
                            {tr.name} ({tr.status})
                          </span>
                        ))}
                      </div>
                    )}

                    {task.error && (
                      <div className="text-xs text-red-500">{task.error}</div>
                    )}

                    {task.output && (
                      <div className="prose prose-sm dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 max-h-80 overflow-y-auto border-t border-slate-200 dark:border-slate-800 pt-2">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{ code: CodeBlockRenderer }}
                        >
                          {task.output}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
