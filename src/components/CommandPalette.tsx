import React, { useEffect, useState } from 'react';
import {
  AppWindow,
  BookOpen,
  Bot,
  Cpu,
  GitBranch,
  GitMerge,
  MessageSquare,
  Plug,
  Plus,
  Radio,
  Rocket,
  Search,
  X,
} from 'lucide-react';
import { AgentProfile, ChatThread, ProviderConfig } from '../types';
import { SettingsPanelType } from './ChatSidebar';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  threads: ChatThread[];
  agents: AgentProfile[];
  providers: ProviderConfig[];
  onSelectThread: (id: string) => void;
  onNewChat: (agentId?: string) => void;
  onSwitchProvider: (providerId: string) => void;
  onOpenPanel: (panel: SettingsPanelType) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  threads,
  agents,
  providers,
  onSelectThread,
  onNewChat,
  onSwitchProvider,
  onOpenPanel,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();

  const navActions: Array<{
    id: string;
    label: string;
    sublabel: string;
    icon: React.ReactNode;
    run: () => void;
  }> = [
    {
      id: 'new-chat',
      label: 'New Conversation',
      sublabel: 'Start a clean thread with current Agent',
      icon: <Plus className="w-4 h-4 text-blue-500" />,
      run: () => {
        onOpenPanel(null);
        onNewChat();
      },
    },
    {
      id: 'studio',
      label: 'Open App Studio (Build & Play)',
      sublabel: 'Build interactive apps & games with AI and test them live',
      icon: <AppWindow className="w-4 h-4 text-blue-500" />,
      run: () => onOpenPanel('studio'),
    },
    {
      id: 'remote',
      label: 'Open Remote Mission Control',
      sublabel: 'Pair PC workstation bridge, run background cloud tasks & one-tap approvals',
      icon: <Radio className="w-4 h-4 text-rose-500" />,
      run: () => onOpenPanel('remote'),
    },
    {
      id: 'workflows',
      label: 'Open Multi-Step Workflows',
      sublabel: 'Chain Agents sequentially for research, audits & prototypes',
      icon: <GitMerge className="w-4 h-4 text-blue-500" />,
      run: () => onOpenPanel('workflows'),
    },
    {
      id: 'knowledge',
      label: 'Open Knowledge Base (RAG)',
      sublabel: 'Manage indexed documents & test semantic chunks',
      icon: <BookOpen className="w-4 h-4 text-emerald-500" />,
      run: () => onOpenPanel('knowledge'),
    },
    {
      id: 'providers',
      label: 'Providers & API Keys',
      sublabel: 'Configure BYOK keys, endpoints & latency benchmarks',
      icon: <Cpu className="w-4 h-4 text-sky-500" />,
      run: () => onOpenPanel('providers'),
    },
    {
      id: 'plugins',
      label: 'Plugins & MCP Hub',
      sublabel: 'Manage tools, Webhooks, JS Sandbox & MCP servers',
      icon: <Plug className="w-4 h-4 text-indigo-500" />,
      run: () => onOpenPanel('plugins'),
    },
    {
      id: 'github',
      label: 'GitHub Workspace',
      sublabel: 'Inspect repository tree, commits & issues',
      icon: <GitBranch className="w-4 h-4 text-slate-400" />,
      run: () => onOpenPanel('github'),
    },
    {
      id: 'release',
      label: 'Release & APK v0.1',
      sublabel: 'PWA install, GitHub Actions APK pipeline & Agent packs',
      icon: <Rocket className="w-4 h-4 text-amber-500" />,
      run: () => onOpenPanel('release'),
    },
  ];

  const matchedActions = navActions.filter(
    (a) =>
      !q ||
      a.label.toLowerCase().includes(q) ||
      a.sublabel.toLowerCase().includes(q)
  );

  const matchedProviders = providers
    .filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q)
    )
    .slice(0, 5);

  const matchedAgents = agents
    .filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q)
    )
    .slice(0, 4);

  const matchedThreads = threads
    .filter(
      (t) =>
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    )
    .slice(0, 6);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-[10vh] px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111622] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
            placeholder="Search chats, switch AI models, launch workflows, or jump to tools..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {matchedActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                Quick Actions
              </div>
              {matchedActions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    act.run();
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {act.icon}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {act.label}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {act.sublabel}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {matchedProviders.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                Switch Model / Provider
              </div>
              {matchedProviders.map((prov) => (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => {
                    onSwitchProvider(prov.id);
                    onOpenPanel(null);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Cpu className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {prov.name}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {prov.model}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchedAgents.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                Start Chat with Agent
              </div>
              {matchedAgents.map((ag) => (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => {
                    onOpenPanel(null);
                    onNewChat(ag.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Bot className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {ag.name}
                    </span>
                  </span>
                  <span className="text-[11px] text-slate-400 truncate">
                    {ag.role}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchedThreads.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-400">
                Conversations
              </div>
              {matchedThreads.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => {
                    onOpenPanel(null);
                    onSelectThread(th.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-xs text-slate-800 dark:text-slate-200 truncate">
                      {th.title}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {th.messages.length} msgs
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
