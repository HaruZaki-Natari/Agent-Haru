import express, { Request, Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  AgentRunRequest,
  GithubWorkspaceConfig,
  McpServerConfig,
  PluginDefinition,
  ProviderConfig,
} from './src/types.js';
import { resolveToolApproval } from './server/approvals.js';
import { callMcpTool, connectMcpServer } from './server/mcp.js';
import { benchmarkProvider, executeAgentStream } from './server/providers.js';
import {
  callWorkstationBridge,
  clearFinishedRemoteTasks,
  listRemoteTasks,
  spawnBackgroundRemoteTask,
  stopRemoteTask,
} from './server/remote.js';
import { buildUnifiedToolList, executeGithubAction, executeUnifiedTool } from './server/tools.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'Agent-Haru',
      version: '0.1.0',
      hasBuiltinGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/agent/run', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const emit = (event: string, data: unknown) => {
      if (res.writableEnded || abortController.signal.aborted) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const payload = req.body as AgentRunRequest;
      if (!payload || !payload.provider || !Array.isArray(payload.messages)) {
        emit('error', { message: 'Invalid agent run request payload.' });
        res.end();
        return;
      }
      await executeAgentStream(payload, emit, abortController.signal);
      emit('done', { ok: true });
    } catch (err) {
      if (!abortController.signal.aborted) {
        emit('error', { message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/providers/benchmark', async (req: Request, res: Response) => {
    try {
      const provider = req.body?.provider as ProviderConfig | undefined;
      if (!provider) {
        res.status(400).json({ error: 'Provider configuration is required.' });
        return;
      }
      const result = await benchmarkProvider(provider);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/tools/execute', async (req: Request, res: Response) => {
    try {
      const { plugin, args, github, kvMemory } = req.body as {
        plugin: PluginDefinition;
        args: Record<string, unknown>;
        github?: GithubWorkspaceConfig;
        kvMemory?: Record<string, string>;
      };
      if (!plugin) {
        res.status(400).json({ error: 'Plugin definition is required.' });
        return;
      }
      const specs = buildUnifiedToolList([{ ...plugin, enabled: true }], [], [plugin.id], [], github);
      const t0 = Date.now();
      const output = await executeUnifiedTool(plugin.name, args || {}, specs, { github, kvMemory });
      res.json({ ok: true, durationMs: Date.now() - t0, output });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/mcp/connect', async (req: Request, res: Response) => {
    try {
      const server = req.body?.server as McpServerConfig | undefined;
      if (!server || !server.url) {
        res.status(400).json({ error: 'MCP server URL is required.' });
        return;
      }
      const result = await connectMcpServer(server);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/mcp/call', async (req: Request, res: Response) => {
    try {
      const { server, toolName, args } = req.body as {
        server: McpServerConfig;
        toolName: string;
        args: Record<string, unknown>;
      };
      if (!server || !toolName) {
        res.status(400).json({ error: 'MCP server and toolName are required.' });
        return;
      }
      const t0 = Date.now();
      const output = await callMcpTool(server, toolName, args || {});
      res.json({ ok: true, durationMs: Date.now() - t0, output });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/github/proxy', async (req: Request, res: Response) => {
    try {
      const { action, params, config } = req.body as {
        action: string;
        params?: Record<string, unknown>;
        config?: GithubWorkspaceConfig;
      };
      if (!action) {
        res.status(400).json({ error: 'GitHub action is required.' });
        return;
      }
      const data = await executeGithubAction(action, params || {}, config);
      res.json({ ok: true, data });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/agent/approve', (req: Request, res: Response) => {
    const { runId, callId, approved, note } = req.body as {
      runId?: string;
      callId?: string;
      approved?: boolean;
      note?: string;
    };
    if (!runId || !callId) {
      res.status(400).json({ ok: false, error: 'runId and callId are required.' });
      return;
    }
    const resolved = resolveToolApproval(runId, callId, {
      approved: Boolean(approved),
      note: typeof note === 'string' ? note : undefined,
    });
    res.json({ ok: resolved });
  });

  app.get('/api/remote/tasks', (_req: Request, res: Response) => {
    res.json({ ok: true, tasks: listRemoteTasks() });
  });

  app.post('/api/remote/tasks', async (req: Request, res: Response) => {
    try {
      const { title, environment, payload } = req.body as {
        title?: string;
        environment?: 'cloud' | 'workstation';
        payload?: AgentRunRequest;
      };
      if (!payload || !payload.provider || !Array.isArray(payload.messages)) {
        res.status(400).json({ ok: false, error: 'Valid AgentRunRequest payload is required.' });
        return;
      }
      const task = await spawnBackgroundRemoteTask(
        title || 'Remote Agent Task',
        environment || 'cloud',
        payload,
        executeAgentStream
      );
      res.json({ ok: true, task });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.post('/api/remote/tasks/:id/stop', (req: Request, res: Response) => {
    const ok = stopRemoteTask(String(req.params.id || ''));
    res.json({ ok });
  });

  app.delete('/api/remote/tasks/completed', (_req: Request, res: Response) => {
    clearFinishedRemoteTasks();
    res.json({ ok: true, tasks: listRemoteTasks() });
  });

  app.post('/api/remote/bridge/test', async (req: Request, res: Response) => {
    try {
      const config = req.body?.config;
      const data = await callWorkstationBridge(config, 'status', {});
      res.json({ ok: true, data });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Agent Haru server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
