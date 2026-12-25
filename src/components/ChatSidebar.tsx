import React, { useState } from 'react';
import {
  AppWindow,
  BookOpen,
  Bot,
  Cpu,
  GitBranch,
  GitMerge,
  MessageSquare,
  PanelLeftClose,
  Pin,
  Plug,
  Plus,
  Radio,
  Rocket,
  Search,
  Trash2,
} from 'lucide-react';
import { AgentProfile, ChatThread } from '../types';

export type SettingsPanelType =
  | 'studio'
  | 'remote'
  | 'workflows'
  | 'knowledge'
  | 'providers'
  | 'plugins'
  | 'github'
  | 'release'
  | null;

interface ChatSidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  onToggleDesktop: () => void;
  threads: ChatThread[];
  activeThreadId: string;
  onSelectThread: (id: string) => void;
  onNewChat: (agentId?: string) => void;
  onDeleteThread: (id: string) => void;
  onTogglePinThread: (id: string) => void;
  agents: AgentProfile[];
  activeAgentId: string;
  onCreateAgent: () => void;
  activeSettingsPanel: SettingsPanelType;
  onOpenSettingsPanel: (panel: SettingsPanelType) => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  isOpen,
  onCloseMobile,
  onToggleDesktop,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  onTogglePinThread,
  agents,
  activeAgentId,
  onCreateAgent,
  activeSettingsPanel,
  onOpenSettingsPanel,
}) => {
  const [search, setSearch] = useState('');

  if (!isOpen) return null;

  const filteredThreads = threads
    .filter((t) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  return (
    <>
      {/* Mobile backdrop */}
      <div
        onClick={onCloseMobile}
        className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        aria-hidden="true"
      />

      <aside className="fixed lg:static inset-y-0 left-0 z-40 w-72 shrink-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0D111A] flex flex-col">
        {/* Top Row: Brand + Collapse + New Chat */}
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onOpenSettingsPanel(null)}
              className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white cursor-pointer"
            >
              Agent Haru
            </button>
            <button
              type="button"
              onClick={onToggleDesktop}
              title="Collapse sidebar"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onOpenSettingsPanel(null);
              onNewChat();
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search chats..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Agents Strip */}
        <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center justify-between mb-1.5 px-1">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Agents
            </span>
            <button
              type="button"
              onClick={onCreateAgent}
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              + Create
            </button>
          </div>
          <div className="space-y-0.5 max-h-28 overflow-y-auto">
            {agents.map((ag) => {
              const selected = ag.id === activeAgentId;
              return (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => {
                    onOpenSettingsPanel(null);
                    onNewChat(ag.id);
                  }}
                  className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    selected
                      ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Bot className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{ag.name}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0 ml-1">
                    {ag.turboMode ? 'Turbo' : 'Pro'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat Threads List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          <div className="px-1.5 pb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Conversations
          </div>
          {filteredThreads.length === 0 ? (
            <div className="px-2 py-4 text-xs text-slate-500 dark:text-slate-400">
              No matching chats.
            </div>
          ) : (
            filteredThreads.map((thread) => {
              const active = thread.id === activeThreadId && !activeSettingsPanel;
              const agent = agents.find((a) => a.id === thread.agentId);
              return (
                <div
                  key={thread.id}
                  onClick={() => {
                    onOpenSettingsPanel(null);
                    onSelectThread(thread.id);
                  }}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 cursor-pointer transition-colors ${
                    active
                      ? 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <MessageSquare className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">
                        {thread.title}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {agent?.name || 'Agent'} · {thread.messages.length} msgs
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePinThread(thread.id);
                      }}
                      title={thread.pinned ? 'Unpin' : 'Pin'}
                      className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer ${
                        thread.pinned ? 'text-blue-500 opacity-100' : 'text-slate-400'
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                    </button>
                    {threads.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteThread(thread.id);
                        }}
                        title="Delete chat"
                        className="p-1 rounded text-slate-400 hover:text-red-500 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Sidebar Navigation: Workflows, Knowledge, Settings & Release */}
        <div className="p-2.5 border-t border-slate-200 dark:border-slate-800/80 space-y-0.5">
          {(
            [
              ['studio', 'App Studio (Live Play)', AppWindow],
              ['remote', 'Remote Mission Control', Radio],
              ['workflows', 'Multi-Step Workflows', GitMerge],
              ['knowledge', 'Knowledge Base (RAG)', BookOpen],
              ['providers', 'Providers & API Keys', Cpu],
              ['plugins', 'Plugins & MCP Hub', Plug],
              ['github', 'GitHub Workspace', GitBranch],
              ['release', 'Release & APK v0.1', Rocket],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = activeSettingsPanel === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onOpenSettingsPanel(active ? null : key)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </aside>
    </>
  );
};
