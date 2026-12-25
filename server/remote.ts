import crypto from 'node:crypto';
import {
  AgentRunRequest,
  RemoteTaskItem,
  RemoteWorkstationConfig,
} from '../src/types.js';
import { assertSafeExternalUrl } from './security.js';

interface ManagedTaskRecord {
  item: RemoteTaskItem;
  abortController: AbortController;
}

const remoteTasks = new Map<string, ManagedTaskRecord>();

export async function callWorkstationBridge(
  config: RemoteWorkstationConfig | undefined,
  action: 'status' | 'exec' | 'list_files' | 'read_file' | 'write_file',
  payload: Record<string, unknown> = {}
): Promise<unknown> {
  if (!config?.enabled || !config.bridgeUrl?.trim()) {
    throw new Error('Remote Workstation Bridge is not enabled or configured.');
  }
  const base = config.bridgeUrl.trim().replace(/\/+$/, '');
  const endpoint = `${base}/haru-bridge`;
  const safeUrl = await assertSafeExternalUrl(endpoint);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'Agent-Haru-Remote/1.0',
  };
  if (config.token?.trim()) {
    headers['Authorization'] = `Bearer ${config.token.trim()}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, ...payload }),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep text
    }
    if (!res.ok) {
      throw new Error(
        `Bridge HTTP ${res.status}: ${
          typeof parsed === 'object' && parsed && 'error' in parsed
            ? String((parsed as { error: unknown }).error)
            : text.slice(0, 250)
        }`
      );
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export function listRemoteTasks(): RemoteTaskItem[] {
  return Array.from(remoteTasks.values())
    .map((r) => r.item)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function stopRemoteTask(taskId: string): boolean {
  const rec = remoteTasks.get(taskId);
  if (!rec) return false;
  rec.abortController.abort();
  rec.item.status = 'stopped';
  rec.item.pendingApproval = undefined;
  rec.item.updatedAt = new Date().toISOString();
  return true;
}

export function clearFinishedRemoteTasks() {
  for (const [id, rec] of remoteTasks.entries()) {
    if (rec.item.status !== 'running' && rec.item.status !== 'waiting_approval') {
      remoteTasks.delete(id);
    }
  }
}

export async function spawnBackgroundRemoteTask(
  title: string,
  environment: 'cloud' | 'workstation',
  reqPayload: AgentRunRequest,
  runner: (
    req: AgentRunRequest,
    emit: (event: string, data: unknown) => void,
    abortSignal?: AbortSignal
  ) => Promise<void>
): Promise<RemoteTaskItem> {
  const taskId = `rt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const runId = crypto.randomUUID();
  const now = new Date().toISOString();
  const abortController = new AbortController();

  const item: RemoteTaskItem = {
    id: taskId,
    runId,
    title: title.slice(0, 80) || 'Background Remote Task',
    environment,
    agentName: reqPayload.agent.name,
    model: reqPayload.provider.model,
    status: 'running',
    output: '',
    thought: '',
    toolTraces: [],
    createdAt: now,
    updatedAt: now,
  };

  if (remoteTasks.size >= 25) {
    const oldest = Array.from(remoteTasks.keys())[0];
    if (oldest) remoteTasks.delete(oldest);
  }
  remoteTasks.set(taskId, { item, abortController });

  const emit = (event: string, raw: unknown) => {
    const data = (raw as Record<string, unknown>) || {};
    item.updatedAt = new Date().toISOString();

    if (event === 'meta' && typeof data.runId === 'string') {
      item.runId = data.runId;
    } else if (event === 'text' && typeof data.text === 'string') {
      item.output += data.text;
    } else if (event === 'thought' && typeof data.text === 'string') {
      item.thought = (item.thought || '') + data.text;
    } else if (event === 'tool_start') {
      item.pendingApproval = undefined;
      if (item.status === 'waiting_approval') item.status = 'running';
      item.toolTraces.push({
        id: String(data.id),
        name: String(data.name),
        args: (data.args as Record<string, unknown>) || {},
        status: 'running',
      });
    } else if (event === 'tool_result') {
      item.pendingApproval = undefined;
      if (item.status === 'waiting_approval') item.status = 'running';
      const id = String(data.id);
      item.toolTraces = item.toolTraces.map((tr) =>
        tr.id === id
          ? {
              ...tr,
              result: data.result,
              ok: Boolean(data.ok),
              durationMs: Number(data.durationMs || 0),
              status: data.ok ? 'completed' : 'error',
            }
          : tr
      );
    } else if (event === 'approval_required') {
      item.status = 'waiting_approval';
      item.pendingApproval = {
        runId: String(data.runId || item.runId),
        callId: String(data.callId || ''),
        toolName: String(data.toolName || ''),
        args: (data.args as Record<string, unknown>) || {},
      };
    } else if (event === 'error') {
      item.error = String(data.message || 'Task error');
      item.status = 'failed';
    }
  };

  void (async () => {
    try {
      await runner(reqPayload, emit, abortController.signal);
      if (abortController.signal.aborted) {
        item.status = 'stopped';
      } else if (item.status !== 'failed') {
        item.status = 'completed';
      }
      item.pendingApproval = undefined;
      item.updatedAt = new Date().toISOString();
    } catch (err) {
      if (abortController.signal.aborted) {
        item.status = 'stopped';
      } else {
        item.status = 'failed';
        item.error = err instanceof Error ? err.message : String(err);
      }
      item.pendingApproval = undefined;
      item.updatedAt = new Date().toISOString();
    }
  })();

  return item;
}
