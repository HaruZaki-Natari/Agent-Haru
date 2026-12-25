import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Download,
  FilePlus2,
  Laptop,
  Loader2,
  Maximize2,
  Play,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  Square,
  Tablet,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { STARTER_APP_PROJECTS } from '../data/appTemplates';
import {
  AgentProfile,
  AppStudioFile,
  AppStudioProject,
  ProviderConfig,
} from '../types';
import {
  compileAppProjectToSrcDoc,
  inferLanguageFromPath,
  parseGeneratedAppFiles,
} from '../utils/appSandbox';
import { CustomDropdown, DropdownOption } from './CustomDropdown';

interface AppBuilderViewProps {
  projects: AppStudioProject[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onSaveProjects: (updater: (prev: AppStudioProject[]) => AppStudioProject[]) => void;
  providers: ProviderConfig[];
  agents: AgentProfile[];
  onSendAppToChat: (title: string, content: string) => void;
}

interface ConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  message: string;
  timestamp: string;
}

const APP_BUILDER_SYSTEM_PROMPT = `You are an expert AI App Studio engineer inside Agent Haru.
Your job is to build or update complete, immediately playable, responsive web applications (games, utilities, dashboards, calculators, interactive tools, or landing pages) that run directly inside a browser sandbox iframe without build steps.

STRICT OUTPUT FORMAT:
Output complete files using fenced code blocks with explicit file attributes:
\`\`\`html file="index.html"
...
\`\`\`
\`\`\`css file="styles.css"
...
\`\`\`
\`\`\`javascript file="app.js"
...
\`\`\`

RULES:
1. Always ensure index.html links <link rel="stylesheet" href="styles.css" /> and <script src="app.js"></script> cleanly (or uses self-contained inline scripts/styles).
2. Make apps genuinely interactive, responsive on both mobile touch screens (390px) and desktop (1280px), and free of external broken image links (use clean CSS, inline SVG, or HTML5 Canvas).
3. Never assume parent window access or localStorage works inside sandboxed frames (use in-memory state variables or try/catch around storage).
4. After the file blocks, include a brief 1-2 sentence summary of what you built or changed.`;

export const AppBuilderView: React.FC<AppBuilderViewProps> = ({
  projects,
  activeProjectId,
  onSelectProject,
  onSaveProjects,
  providers,
  agents,
  onSendAppToChat,
}) => {
  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0];
  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    providers[0]?.id || ''
  );
  const [viewTab, setViewTab] = useState<'preview' | 'code' | 'console'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    activeProject?.files[0]?.path || 'index.html'
  );
  const [prompt, setPrompt] = useState('');
  const [isBuilding, setIsBuilding] = useState(false);
  const [streamLog, setStreamLog] = useState('');
  const [buildError, setBuildError] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState(0);
  const [fullscreenPlay, setFullscreenPlay] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFileInput, setShowNewFileInput] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const fullscreenIframeRef = useRef<HTMLIFrameElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!providers.some((p) => p.id === selectedProviderId)) {
      setSelectedProviderId(providers[0]?.id || '');
    }
  }, [providers, selectedProviderId]);

  useEffect(() => {
    if (
      activeProject &&
      !activeProject.files.some((f) => f.path === selectedFilePath)
    ) {
      setSelectedFilePath(activeProject.files[0]?.path || 'index.html');
    }
  }, [activeProject, selectedFilePath]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const fromMain = ev.source === iframeRef.current?.contentWindow;
      const fromFull = ev.source === fullscreenIframeRef.current?.contentWindow;
      if (!fromMain && !fromFull) return;
      const data = ev.data as
        | {
            source?: string;
            level?: 'log' | 'info' | 'warn' | 'error';
            message?: string;
            timestamp?: string;
          }
        | undefined;
      if (!data || data.source !== 'haru-app-sandbox' || !data.message) return;
      setConsoleLogs((prev) => [
        ...prev.slice(-149),
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          level: data.level || 'log',
          message: String(data.message),
          timestamp: data.timestamp || new Date().toLocaleTimeString(),
        },
      ]);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const compiledSrcDoc = useMemo(
    () => compileAppProjectToSrcDoc(activeProject?.files || []),
    [activeProject?.files]
  );

  const projectOptions: DropdownOption[] = projects.map((p) => ({
    value: p.id,
    label: p.name,
    sublabel: `${p.files.length} files`,
  }));

  const providerOptions: DropdownOption[] = providers.map((p) => ({
    value: p.id,
    label: p.name,
    sublabel: p.model,
  }));

  const activeFile =
    activeProject?.files.find((f) => f.path === selectedFilePath) ||
    activeProject?.files[0];

  const errorCount = consoleLogs.filter((c) => c.level === 'error').length;

  const updateActiveProject = (updater: (p: AppStudioProject) => AppStudioProject) => {
    if (!activeProject) return;
    onSaveProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? updater(p) : p))
    );
  };

  const handleCreateBlankProject = () => {
    const id = `app_${Date.now()}`;
    const blank: AppStudioProject = {
      id,
      name: `Untitled App ${projects.length + 1}`,
      description: 'Custom interactive web app built in Agent Haru App Studio.',
      updatedAt: new Date().toISOString(),
      history: [],
      files: [
        {
          path: 'index.html',
          language: 'html',
          content: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New App</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="container">
    <h1>Ready to Build</h1>
    <p>Describe what you want to create in the prompt box and press Build App.</p>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
        },
        {
          path: 'styles.css',
          language: 'css',
          content: `body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0f172a; color: #f8fafc; font-family: system-ui, sans-serif; }
.container { text-align: center; padding: 24px; max-width: 440px; }`,
        },
        {
          path: 'app.js',
          language: 'javascript',
          content: `console.log('App Studio canvas initialized');`,
        },
      ],
    };
    onSaveProjects((prev) => [blank, ...prev]);
    onSelectProject(id);
    setSelectedFilePath('index.html');
    setConsoleLogs([]);
    setIframeKey((k) => k + 1);
  };

  const handleCloneStarter = (starter: AppStudioProject) => {
    const id = `app_${Date.now()}`;
    const cloned: AppStudioProject = {
      ...starter,
      id,
      name: `${starter.name} (Copy)`,
      updatedAt: new Date().toISOString(),
    };
    onSaveProjects((prev) => [cloned, ...prev]);
    onSelectProject(id);
    setConsoleLogs([]);
    setViewTab('preview');
    setIframeKey((k) => k + 1);
  };

  const handleDeleteProject = () => {
    if (!activeProject || projects.length <= 1) return;
    const remaining = projects.filter((p) => p.id !== activeProject.id);
    onSaveProjects(() => remaining);
    onSelectProject(remaining[0].id);
  };

  const handleBuildWithAi = async () => {
    const trimmed = prompt.trim();
    const provider =
      providers.find((p) => p.id === selectedProviderId) || providers[0];
    if (!trimmed || !provider || !activeProject || isBuilding) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsBuilding(true);
    setBuildError(null);
    setStreamLog('');

    const currentSnapshot = activeProject.files
      .map((f) => `### ${f.path}\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
      .join('\n\n');

    const userPrompt = `PROJECT NAME: ${activeProject.name}

CURRENT PROJECT FILES:
${currentSnapshot}

USER REQUEST:
${trimmed}`;

    const builderAgent: AgentProfile = {
      ...(agents[0] || {
        id: 'builder-agent',
        name: 'App Studio Builder',
        role: 'Full-Stack App Builder',
        enabledPluginIds: [],
        enabledMcpIds: [],
        turboMode: false,
        parallelTools: false,
        maxSteps: 1,
      }),
      systemInstruction: APP_BUILDER_SYSTEM_PROMPT,
      enabledPluginIds: [],
      enabledMcpIds: [],
      maxSteps: 1,
    };

    let accumulated = '';
    try {
      const res = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: userPrompt }],
          agent: builderAgent,
          provider,
          plugins: [],
          mcpServers: [],
          chatOptions: {
            thinkingLevel: 'medium',
            temperature: 0.35,
          },
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`Server error (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';
        for (const frame of frames) {
          let evName = 'message';
          let dataStr = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) evName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          try {
            const payload = JSON.parse(dataStr) as Record<string, unknown>;
            if (evName === 'text' && typeof payload.text === 'string') {
              accumulated += payload.text;
              setStreamLog(accumulated);
            } else if (evName === 'error') {
              throw new Error(String(payload.message || 'Build failed'));
            }
          } catch (inner) {
            if (inner instanceof Error && evName === 'error') throw inner;
          }
        }
      }

      const { files: nextFiles, summary } = parseGeneratedAppFiles(
        accumulated,
        activeProject.files
      );
      if (nextFiles.length === 0) {
        throw new Error('Model did not return valid HTML/CSS/JS code blocks.');
      }

      updateActiveProject((proj) => ({
        ...proj,
        files: nextFiles,
        updatedAt: new Date().toISOString(),
        history: [
          {
            id: `hist_${Date.now()}`,
            prompt: trimmed,
            summary,
            createdAt: new Date().toISOString(),
          },
          ...proj.history,
        ],
      }));
      setPrompt('');
      setConsoleLogs([]);
      setViewTab('preview');
      setIframeKey((k) => k + 1);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setBuildError(err instanceof Error ? err.message : 'App build failed');
      }
    } finally {
      abortRef.current = null;
      setIsBuilding(false);
    }
  };

  const handleStopBuild = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsBuilding(false);
  };

  const handleDownloadHtml = () => {
    if (!activeProject) return;
    const blob = new Blob([compiledSrcDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'app'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddNewFile = () => {
    const clean = newFileName.trim().replace(/^\/+/, '');
    if (!clean || !activeProject) return;
    if (activeProject.files.some((f) => f.path === clean)) {
      setSelectedFilePath(clean);
      setNewFileName('');
      setShowNewFileInput(false);
      return;
    }
    const created: AppStudioFile = {
      path: clean,
      language: inferLanguageFromPath(clean),
      content: '',
    };
    updateActiveProject((p) => ({
      ...p,
      files: [...p.files, created],
      updatedAt: new Date().toISOString(),
    }));
    setSelectedFilePath(clean);
    setNewFileName('');
    setShowNewFileInput(false);
  };

  if (!activeProject) return null;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-50 dark:bg-[#0B0F17]">
      {/* Studio Workspace Toolbar */}
      <div className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <CustomDropdown
            value={activeProject.id}
            options={projectOptions}
            onChange={(val) => {
              onSelectProject(val);
              setConsoleLogs([]);
              setIframeKey((k) => k + 1);
            }}
            panelTitle="Saved Apps"
            ariaLabel="Select App Project"
          />

          <input
            type="text"
            value={activeProject.name}
            onChange={(e) =>
              updateActiveProject((p) => ({
                ...p,
                name: e.target.value,
                updatedAt: new Date().toISOString(),
              }))
            }
            aria-label="App Name"
            className="w-40 sm:w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button
            type="button"
            onClick={handleCreateBlankProject}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New App
          </button>

          {projects.length > 1 && (
            <button
              type="button"
              onClick={handleDeleteProject}
              title="Delete active app"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <CustomDropdown
            value={selectedProviderId}
            options={providerOptions}
            onChange={setSelectedProviderId}
            panelTitle="Builder AI Model"
            ariaLabel="Builder AI Model"
          />

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export HTML
          </button>

          <button
            type="button"
            onClick={() =>
              onSendAppToChat(
                `App: ${activeProject.name}`,
                `Built in App Studio:\n\n\`\`\`html\n${compiledSrcDoc}\n\`\`\``
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Share to Chat
          </button>
        </div>
      </div>

      {/* Main Split Workspace: AI Builder Left + Live Playable Stage Right */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left: AI App Builder & History */}
        <section className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111A] flex flex-col min-h-0 max-h-[45vh] lg:max-h-none">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                App Builder Prompt
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Describe a new app or ask AI to add features to the live canvas.
              </p>
            </div>

            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  handleBuildWithAi();
                }
              }}
              placeholder="e.g. Create a retro brick breaker game with combo points, sound effects, and mobile touch controls..."
              className="w-full resize-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            {buildError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                {buildError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400 font-mono">
                {activeProject.files.length} files · Ctrl+Enter
              </span>
              {isBuilding ? (
                <button
                  type="button"
                  onClick={handleStopBuild}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop Build
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleBuildWithAi}
                  disabled={!prompt.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Build App
                </button>
              )}
            </div>
          </div>

          {/* Starter Blueprints & Build History */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {isBuilding && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-600/5 p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating multi-file app code...</span>
                </div>
                {streamLog && (
                  <pre className="max-h-36 overflow-y-auto text-[11px] font-mono text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                    {streamLog.slice(-600)}
                  </pre>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Starter Apps (1-Click Play)
              </div>
              <div className="space-y-1.5">
                {STARTER_APP_PROJECTS.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleCloneStarter(tpl)}
                    className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2.5 hover:border-blue-500/60 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {tpl.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {tpl.description}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Iteration History
              </div>
              {activeProject.history.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No AI iterations recorded yet. Enter a prompt above to build.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeProject.history.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1"
                    >
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                        {h.prompt}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {h.summary}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {new Date(h.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right: Segmented Preview / Code / Console Workbench */}
        <section className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Canvas Control Bar */}
          <div className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
              <button
                type="button"
                onClick={() => setViewTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewTab === 'preview'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Play className="w-3.5 h-3.5" />
                Preview
              </button>
              <button
                type="button"
                onClick={() => setViewTab('code')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewTab === 'code'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Code
              </button>
              <button
                type="button"
                onClick={() => setViewTab('console')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewTab === 'console'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Console ({consoleLogs.length}
                {errorCount > 0 ? ` · ${errorCount} err` : ''})
              </button>
            </div>

            {viewTab === 'preview' && (
              <div className="flex items-center gap-1.5">
                <div className="hidden sm:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewport('desktop')}
                    title="Desktop viewport"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewport === 'desktop'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Laptop className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('tablet')}
                    title="Tablet viewport (768px)"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewport === 'tablet'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Tablet className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport('mobile')}
                    title="Mobile viewport (390px)"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewport === 'mobile'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setConsoleLogs([]);
                    setIframeKey((k) => k + 1);
                  }}
                  title="Reload preview"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Reload
                </button>

                <button
                  type="button"
                  onClick={() => setFullscreenPlay(true)}
                  title="Play fullscreen"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Fullscreen
                </button>
              </div>
            )}
          </div>

          {/* Active Stage Body */}
          {viewTab === 'preview' ? (
            <div className="flex-1 overflow-auto bg-slate-100 dark:bg-[#070A10] p-2 sm:p-4 flex items-center justify-center">
              <div
                className={`h-full min-h-[380px] bg-white rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-lg transition-all ${
                  viewport === 'mobile'
                    ? 'w-[390px] max-w-full'
                    : viewport === 'tablet'
                      ? 'w-[768px] max-w-full'
                      : 'w-full'
                }`}
              >
                <iframe
                  key={`${activeProject.id}-${iframeKey}`}
                  ref={iframeRef}
                  title={`Live Preview - ${activeProject.name}`}
                  sandbox="allow-scripts allow-forms allow-modals"
                  srcDoc={compiledSrcDoc}
                  className="w-full h-full border-0 bg-white"
                />
              </div>
            </div>
          ) : viewTab === 'code' ? (
            <div className="flex-1 flex flex-col sm:flex-row min-h-0 overflow-hidden bg-slate-950 text-slate-100">
              {/* File List */}
              <div className="w-full sm:w-52 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-800 p-2.5 space-y-1.5 overflow-y-auto">
                <div className="flex items-center justify-between px-1.5 py-1">
                  <span className="text-[11px] font-semibold text-slate-400">
                    Project Files
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNewFileInput((v) => !v)}
                    title="Add file"
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {showNewFileInput && (
                  <div className="flex gap-1 px-1">
                    <input
                      type="text"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddNewFile();
                      }}
                      placeholder="utils.js"
                      className="flex-1 min-w-0 rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddNewFile}
                      className="rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                )}

                {activeProject.files.map((f) => {
                  const selected = f.path === activeFile?.path;
                  return (
                    <div
                      key={f.path}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-mono cursor-pointer ${
                        selected
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-300 hover:bg-slate-900'
                      }`}
                      onClick={() => setSelectedFilePath(f.path)}
                    >
                      <span className="truncate">{f.path}</span>
                      {activeProject.files.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateActiveProject((p) => ({
                              ...p,
                              files: p.files.filter((x) => x.path !== f.path),
                            }));
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Editable Code Editor */}
              {activeFile && (
                <div className="flex-1 flex flex-col min-w-0 min-h-0">
                  <div className="px-4 py-2 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
                    <span>{activeFile.path}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setViewTab('preview');
                        setIframeKey((k) => k + 1);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-xs font-sans font-semibold text-white hover:bg-blue-500 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Run Updated Code
                    </button>
                  </div>
                  <textarea
                    value={activeFile.content}
                    spellCheck={false}
                    onChange={(e) => {
                      const nextContent = e.target.value;
                      updateActiveProject((p) => ({
                        ...p,
                        updatedAt: new Date().toISOString(),
                        files: p.files.map((f) =>
                          f.path === activeFile.path
                            ? { ...f, content: nextContent }
                            : f
                        ),
                      }));
                    }}
                    className="flex-1 w-full resize-none bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 bg-slate-950 text-slate-100">
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-400">
                  Sandbox Runtime Console
                </span>
                <button
                  type="button"
                  onClick={() => setConsoleLogs([])}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Clear Logs
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3 font-mono text-xs space-y-1">
                {consoleLogs.length === 0 ? (
                  <div className="text-slate-500 p-4">
                    No runtime console messages or errors captured yet. Interact with the Preview tab to inspect logs.
                  </div>
                ) : (
                  consoleLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className={`flex items-start gap-3 rounded px-2.5 py-1.5 ${
                        entry.level === 'error'
                          ? 'bg-red-500/10 text-red-300'
                          : entry.level === 'warn'
                            ? 'bg-amber-500/10 text-amber-300'
                            : 'text-slate-200'
                      }`}
                    >
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {entry.timestamp}
                      </span>
                      <span className="uppercase text-[10px] font-semibold shrink-0 w-10">
                        {entry.level}
                      </span>
                      <span className="whitespace-pre-wrap break-words">
                        {entry.message}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Fullscreen Play Modal */}
      {fullscreenPlay && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col">
          <div className="h-12 px-4 border-b border-slate-800 flex items-center justify-between text-xs text-slate-200 shrink-0">
            <span className="font-semibold truncate">{activeProject.name}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIframeKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => setFullscreenPlay(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Exit Fullscreen
              </button>
            </div>
          </div>
          <iframe
            key={`full-${activeProject.id}-${iframeKey}`}
            ref={fullscreenIframeRef}
            title={`Fullscreen Play - ${activeProject.name}`}
            sandbox="allow-scripts allow-forms allow-modals"
            srcDoc={compiledSrcDoc}
            className="flex-1 w-full border-0 bg-white"
          />
        </div>
      )}
    </div>
  );
};
