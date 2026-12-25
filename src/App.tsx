import React, { useEffect, useState } from 'react';
import { ArrowLeft, PanelLeftOpen } from 'lucide-react';
import { AppBuilderView } from './components/AppBuilderView';
import { ChatSidebar, SettingsPanelType } from './components/ChatSidebar';
import { ChatWorkspace } from './components/ChatWorkspace';
import { CommandPalette } from './components/CommandPalette';
import { GithubView } from './components/GithubView';
import { KnowledgeView } from './components/KnowledgeView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PluginsMcpView } from './components/PluginsMcpView';
import { ProvidersView } from './components/ProvidersView';
import { ReleaseView } from './components/ReleaseView';
import { RemoteControlView } from './components/RemoteControlView';
import { WorkflowsView } from './components/WorkflowsView';
import { STARTER_APP_PROJECTS } from './data/appTemplates';
import {
  DEFAULT_AGENTS,
  DEFAULT_GITHUB_CONFIG,
  DEFAULT_MCP_SERVERS,
  DEFAULT_PLUGINS,
  DEFAULT_PROVIDERS,
  DEFAULT_WORKFLOWS,
} from './data/defaults';
import {
  AgentProfile,
  AppStudioProject,
  ChatThread,
  GithubWorkspaceConfig,
  KnowledgeDoc,
  McpServerConfig,
  PluginDefinition,
  ProviderConfig,
  RemoteWorkstationConfig,
  WorkflowDefinition,
} from './types';

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mergeDefaultPlugins(saved: PluginDefinition[]): PluginDefinition[] {
  const existingIds = new Set(saved.map((p) => p.id));
  const missing = DEFAULT_PLUGINS.filter((p) => !existingIds.has(p.id));
  return missing.length > 0 ? [...saved, ...missing] : saved;
}

function mergeDefaultAgents(saved: AgentProfile[]): AgentProfile[] {
  const newBuiltinIds = ['builtin-knowledge-search', 'builtin-data-transform'];
  return saved.map((ag) => {
    if (ag.id === 'agent-haru-turbo' || ag.id === 'agent-haru-coder') {
      const missing = newBuiltinIds.filter((id) => !ag.enabledPluginIds.includes(id));
      if (missing.length > 0) {
        return { ...ag, enabledPluginIds: [...ag.enabledPluginIds, ...missing] };
      }
    }
    return ag;
  });
}

function createInitialThread(agentId: string, providerId?: string): ChatThread {
  const now = new Date().toISOString();
  return {
    id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Conversation',
    agentId,
    providerId,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function App() {
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [settingsPanel, setSettingsPanel] = useState<SettingsPanelType>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    loadStored('haru_dark_mode', true)
  );

  const [providers, setProviders] = useState<ProviderConfig[]>(() =>
    loadStored('haru_providers_v1', DEFAULT_PROVIDERS)
  );
  const [plugins, setPlugins] = useState<PluginDefinition[]>(() =>
    mergeDefaultPlugins(loadStored('haru_plugins_v1', DEFAULT_PLUGINS))
  );
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>(() =>
    loadStored('haru_mcp_v1', DEFAULT_MCP_SERVERS)
  );
  const [github, setGithub] = useState<GithubWorkspaceConfig>(() =>
    loadStored('haru_github_v1', DEFAULT_GITHUB_CONFIG)
  );
  const [agents, setAgents] = useState<AgentProfile[]>(() =>
    mergeDefaultAgents(loadStored('haru_agents_v1', DEFAULT_AGENTS))
  );
  const [threads, setThreads] = useState<ChatThread[]>(() => {
    const saved = loadStored<ChatThread[]>('haru_threads_v1', []);
    if (saved.length > 0) return saved;
    return [createInitialThread(DEFAULT_AGENTS[0].id, DEFAULT_AGENTS[0].providerId)];
  });
  const [activeThreadId, setActiveThreadId] = useState<string>(() =>
    loadStored('haru_active_thread_v1', '')
  );
  const [kvMemory, setKvMemory] = useState<Record<string, string>>(() =>
    loadStored('haru_kv_memory_v1', {})
  );
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>(() =>
    loadStored('haru_knowledge_v1', [])
  );
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>(() =>
    loadStored('haru_workflows_v1', DEFAULT_WORKFLOWS)
  );
  const [remoteWorkstation, setRemoteWorkstation] = useState<RemoteWorkstationConfig>(() =>
    loadStored('haru_remote_workstation_v1', {
      enabled: false,
      name: 'My Workstation',
      bridgeUrl: '',
      token: '',
    })
  );
  const [appProjects, setAppProjects] = useState<AppStudioProject[]>(() => {
    const saved = loadStored<AppStudioProject[]>('haru_app_projects_v1', []);
    return saved.length > 0 ? saved : STARTER_APP_PROJECTS;
  });
  const [activeAppProjectId, setActiveAppProjectId] = useState<string>(() =>
    loadStored('haru_active_app_id_v1', STARTER_APP_PROJECTS[0].id)
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('haru_dark_mode', JSON.stringify(darkMode));
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem('haru_providers_v1', JSON.stringify(providers));
  }, [providers]);

  useEffect(() => {
    localStorage.setItem('haru_plugins_v1', JSON.stringify(plugins));
  }, [plugins]);

  useEffect(() => {
    localStorage.setItem('haru_mcp_v1', JSON.stringify(mcpServers));
  }, [mcpServers]);

  useEffect(() => {
    localStorage.setItem('haru_github_v1', JSON.stringify(github));
  }, [github]);

  useEffect(() => {
    localStorage.setItem('haru_agents_v1', JSON.stringify(agents));
  }, [agents]);

  useEffect(() => {
    localStorage.setItem('haru_threads_v1', JSON.stringify(threads));
  }, [threads]);

  useEffect(() => {
    localStorage.setItem('haru_active_thread_v1', JSON.stringify(activeThreadId));
  }, [activeThreadId]);

  useEffect(() => {
    localStorage.setItem('haru_kv_memory_v1', JSON.stringify(kvMemory));
  }, [kvMemory]);

  useEffect(() => {
    localStorage.setItem('haru_knowledge_v1', JSON.stringify(knowledgeDocs));
  }, [knowledgeDocs]);

  useEffect(() => {
    localStorage.setItem('haru_workflows_v1', JSON.stringify(workflows));
  }, [workflows]);

  useEffect(() => {
    localStorage.setItem(
      'haru_remote_workstation_v1',
      JSON.stringify(remoteWorkstation)
    );
  }, [remoteWorkstation]);

  useEffect(() => {
    localStorage.setItem('haru_app_projects_v1', JSON.stringify(appProjects));
  }, [appProjects]);

  useEffect(() => {
    localStorage.setItem('haru_active_app_id_v1', JSON.stringify(activeAppProjectId));
  }, [activeAppProjectId]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0];
  const activeAgent = agents.find((a) => a.id === activeThread.agentId) || agents[0];

  const handleNewChat = (agentId?: string) => {
    const targetAgent = agents.find((a) => a.id === agentId) || activeAgent;
    const created = createInitialThread(targetAgent.id, targetAgent.providerId);
    setThreads((prev) => [created, ...prev]);
    setActiveThreadId(created.id);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  const handleDeleteThread = (id: string) => {
    if (threads.length <= 1) return;
    const next = threads.filter((t) => t.id !== id);
    setThreads(next);
    if (activeThread.id === id) {
      setActiveThreadId(next[0].id);
    }
  };

  const handleTogglePinThread = (id: string) => {
    setThreads((prev) =>
      prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t))
    );
  };

  const handleSaveAgent = (updated: AgentProfile) => {
    setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  const handleCreateAgent = () => {
    const id = `agent_${Date.now()}`;
    const created: AgentProfile = {
      id,
      name: `Haru Agent ${agents.length + 1}`,
      role: 'Custom Agent',
      systemInstruction:
        'You are a fast, precise AI agent. Use enabled tools whenever helpful.',
      providerId: providers[0]?.id || DEFAULT_PROVIDERS[0].id,
      enabledPluginIds: plugins.filter((p) => p.enabled).map((p) => p.id),
      enabledMcpIds: mcpServers.filter((m) => m.enabled).map((m) => m.id),
      turboMode: true,
      parallelTools: true,
      maxSteps: 6,
    };
    setAgents((prev) => [...prev, created]);
    handleNewChat(id);
    setSettingsPanel(null);
  };

  const handleSendWorkflowResultToChat = (title: string, finalOutput: string) => {
    const now = new Date().toISOString();
    const newThread: ChatThread = {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 42) || 'Workflow Result',
      agentId: activeAgent.id,
      providerId: activeAgent.providerId,
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: `msg_${Date.now()}_wf`,
          role: 'assistant',
          content: finalOutput,
          createdAt: now,
        },
      ],
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    setSettingsPanel(null);
  };

  const handleOpenCodeInAppStudio = (code: string, lang: string) => {
    const id = `app_${Date.now()}`;
    const htmlContent =
      lang === 'svg'
        ? `<!doctype html><html><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0f172a;">${code}</body></html>`
        : code;
    const project: AppStudioProject = {
      id,
      name: `Chat App ${appProjects.length + 1}`,
      description: 'Imported from chat artifact code block.',
      updatedAt: new Date().toISOString(),
      history: [
        {
          id: `hist_${Date.now()}`,
          prompt: 'Imported from Chat conversation',
          summary: 'Loaded HTML artifact into App Studio.',
          createdAt: new Date().toISOString(),
        },
      ],
      files: [
        {
          path: 'index.html',
          language: 'html',
          content: htmlContent,
        },
      ],
    };
    setAppProjects((prev) => [project, ...prev]);
    setActiveAppProjectId(id);
    setSettingsPanel('studio');
  };

  return (
    <div className="h-screen w-full flex overflow-hidden bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      <ChatSidebar
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onToggleDesktop={() => setSidebarOpen(false)}
        threads={threads}
        activeThreadId={activeThread.id}
        onSelectThread={(id) => {
          setActiveThreadId(id);
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setSidebarOpen(false);
          }
        }}
        onNewChat={handleNewChat}
        onDeleteThread={handleDeleteThread}
        onTogglePinThread={handleTogglePinThread}
        agents={agents}
        activeAgentId={activeAgent.id}
        onCreateAgent={handleCreateAgent}
        activeSettingsPanel={settingsPanel}
        onOpenSettingsPanel={(panel) => {
          setSettingsPanel(panel);
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            setSidebarOpen(false);
          }
        }}
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {settingsPanel === null ? (
          <ChatWorkspace
            sidebarOpen={sidebarOpen}
            onOpenSidebar={() => setSidebarOpen(true)}
            thread={activeThread}
            onUpdateThread={(updater) =>
              setThreads((prev) =>
                prev.map((t) => (t.id === activeThread.id ? updater(t) : t))
              )
            }
            agents={agents}
            onSaveAgent={handleSaveAgent}
            onCreateAgent={handleCreateAgent}
            providers={providers}
            plugins={plugins}
            mcpServers={mcpServers}
            github={github}
            kvMemory={kvMemory}
            onSaveKvMemory={setKvMemory}
            knowledgeDocs={knowledgeDocs}
            remoteWorkstation={remoteWorkstation}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((d) => !d)}
            onOpenSettingsPanel={setSettingsPanel}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onOpenInAppStudio={handleOpenCodeInAppStudio}
          />
        ) : (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E131D] px-4 sm:px-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {!sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <PanelLeftOpen className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSettingsPanel(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Chat
                </button>
              </div>
            </div>

            {settingsPanel === 'studio' && (
              <AppBuilderView
                projects={appProjects}
                activeProjectId={activeAppProjectId}
                onSelectProject={setActiveAppProjectId}
                onSaveProjects={setAppProjects}
                providers={providers}
                agents={agents}
                onSendAppToChat={handleSendWorkflowResultToChat}
              />
            )}

            {settingsPanel === 'remote' && (
              <RemoteControlView
                workstation={remoteWorkstation}
                onSaveWorkstation={setRemoteWorkstation}
                agents={agents}
                providers={providers}
                plugins={plugins}
                mcpServers={mcpServers}
                github={github}
                kvMemory={kvMemory}
                knowledgeDocs={knowledgeDocs}
                onOpenResultInChat={handleSendWorkflowResultToChat}
              />
            )}

            {settingsPanel === 'workflows' && (
              <WorkflowsView
                workflows={workflows}
                onSaveWorkflows={setWorkflows}
                agents={agents}
                providers={providers}
                plugins={plugins}
                mcpServers={mcpServers}
                github={github}
                kvMemory={kvMemory}
                knowledgeDocs={knowledgeDocs}
                onSendResultToChat={handleSendWorkflowResultToChat}
              />
            )}

            {settingsPanel === 'knowledge' && (
              <KnowledgeView docs={knowledgeDocs} onSaveDocs={setKnowledgeDocs} />
            )}

            {settingsPanel === 'providers' && (
              <ProvidersView
                providers={providers}
                onSaveProvider={(updated) =>
                  setProviders((prev) =>
                    prev.map((p) => (p.id === updated.id ? updated : p))
                  )
                }
                onAddProvider={(created) =>
                  setProviders((prev) => [...prev, created])
                }
                onDeleteProvider={(id) =>
                  setProviders((prev) => prev.filter((p) => p.id !== id))
                }
              />
            )}

            {settingsPanel === 'plugins' && (
              <PluginsMcpView
                plugins={plugins}
                onSavePlugins={setPlugins}
                onBindPluginToActiveAgent={(pluginId) => {
                  if (!activeAgent.enabledPluginIds.includes(pluginId)) {
                    handleSaveAgent({
                      ...activeAgent,
                      enabledPluginIds: [...activeAgent.enabledPluginIds, pluginId],
                    });
                  }
                }}
                mcpServers={mcpServers}
                onSaveMcpServers={setMcpServers}
                onBindMcpToActiveAgent={(mcpId) => {
                  if (!activeAgent.enabledMcpIds.includes(mcpId)) {
                    handleSaveAgent({
                      ...activeAgent,
                      enabledMcpIds: [...activeAgent.enabledMcpIds, mcpId],
                    });
                  }
                }}
              />
            )}

            {settingsPanel === 'github' && (
              <GithubView config={github} onSaveConfig={setGithub} />
            )}

            {settingsPanel === 'release' && (
              <ReleaseView
                agents={agents}
                providers={providers}
                plugins={plugins}
                mcpServers={mcpServers}
                onImportBundle={(bundle) => {
                  if (Array.isArray(bundle.providers) && bundle.providers.length > 0) {
                    setProviders(bundle.providers);
                  }
                  if (Array.isArray(bundle.plugins) && bundle.plugins.length > 0) {
                    setPlugins(bundle.plugins);
                  }
                  if (Array.isArray(bundle.mcpServers)) {
                    setMcpServers(bundle.mcpServers);
                  }
                  if (Array.isArray(bundle.agents) && bundle.agents.length > 0) {
                    setAgents(bundle.agents);
                  }
                }}
              />
            )}
          </div>
        )}
      </main>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        threads={threads}
        agents={agents}
        providers={providers}
        onSelectThread={setActiveThreadId}
        onNewChat={handleNewChat}
        onSwitchProvider={(providerId) =>
          setThreads((prev) =>
            prev.map((t) =>
              t.id === activeThread.id ? { ...t, providerId } : t
            )
          )
        }
        onOpenPanel={setSettingsPanel}
      />

      <OfflineIndicator />
    </div>
  );
}

export default App;
