import React, { useEffect, useState } from 'react';
import {
  FileText,
  Folder,
  GitBranch,
  GitCommit,
  AlertCircle,
  Loader2,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { GithubWorkspaceConfig } from '../types';

interface GithubViewProps {
  config: GithubWorkspaceConfig;
  onSaveConfig: (config: GithubWorkspaceConfig) => void;
}

interface GhEntry {
  name: string;
  path: string;
  type: string;
  size?: number;
}

interface GhCommit {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

interface GhIssue {
  number: number;
  title: string;
  state: string;
  is_pr: boolean;
  user: string;
  url: string;
}

export const GithubView: React.FC<GithubViewProps> = ({ config, onSaveConfig }) => {
  const [repoInfo, setRepoInfo] = useState<Record<string, unknown> | null>(null);
  const [files, setFiles] = useState<GhEntry[]>([]);
  const [currentPath, setCurrentPath] = useState('');
  const [fileContent, setFileContent] = useState<{ path: string; content: string } | null>(null);
  const [commits, setCommits] = useState<GhCommit[]>([]);
  const [issues, setIssues] = useState<GhIssue[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ name: string; path: string; url: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const callGh = async (action: string, params: Record<string, unknown> = {}) => {
    const res = await fetch('/api/github/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, params, config }),
    });
    const payload = await res.json();
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || 'GitHub API error');
    }
    return payload.data;
  };

  const loadRepo = async (dirPath = '') => {
    setLoading(true);
    setError(null);
    setFileContent(null);
    try {
      const [info, tree, commitList, issueList] = await Promise.all([
        callGh('repo_info'),
        callGh('list_files', { path: dirPath }),
        callGh('list_commits', { limit: 8 }),
        callGh('list_issues', { state: 'open' }),
      ]);
      setRepoInfo(info);
      setFiles(Array.isArray(tree) ? tree : []);
      setCommits(Array.isArray(commitList) ? commitList : []);
      setIssues(Array.isArray(issueList) ? issueList : []);
      setCurrentPath(dirPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load repository');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRepo('');
  }, []);

  const openEntry = async (entry: GhEntry) => {
    if (entry.type === 'dir') {
      await loadRepo(entry.path);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await callGh('read_file', { path: entry.path });
      setFileContent({ path: data.path, content: data.content });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read file');
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await callGh('search_code', { query: searchQuery });
      setSearchResults(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              GitHub Repository Workspace
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Browse files, commits, issues, and attach real-time GitHub tools directly to Agent Haru.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.autoAttachTools}
              onChange={(e) =>
                onSaveConfig({ ...config, autoAttachTools: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-600"
            />
            Attach GitHub Repo Tools to Active Agent
          </label>
        </div>

        {/* Connection Bar */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Repository (owner/repo)
            </label>
            <input
              type="text"
              value={config.repo}
              onChange={(e) => onSaveConfig({ ...config, repo: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Branch
            </label>
            <input
              type="text"
              value={config.branch}
              onChange={(e) => onSaveConfig({ ...config, branch: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Optional GitHub Token (for private repos / higher rate limit)
            </label>
            <input
              type="password"
              value={config.token || ''}
              onChange={(e) => onSaveConfig({ ...config, token: e.target.value })}
              placeholder="ghp_... (optional for public repos)"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => loadRepo('')}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Sync Repo
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-500 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {repoInfo && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-4">
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {String(repoInfo.full_name)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Star className="w-3.5 h-3.5 text-amber-500" />
              {String(repoInfo.stars ?? 0)}
            </span>
            <span className="inline-flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5" />
              {String(repoInfo.default_branch ?? config.branch)}
            </span>
            <span>Open issues: {String(repoInfo.open_issues ?? 0)}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* File Explorer & Viewer */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-600 dark:text-slate-300">
                  /{currentPath}
                </span>
                {currentPath && (
                  <button
                    type="button"
                    onClick={() => {
                      const parent = currentPath.split('/').slice(0, -1).join('/');
                      loadRepo(parent);
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Up one level
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {files.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => openEntry(f)}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left cursor-pointer"
                  >
                    <span className="flex items-center gap-2 font-mono text-slate-800 dark:text-slate-200">
                      {f.type === 'dir' ? (
                        <Folder className="w-4 h-4 text-blue-500" />
                      ) : (
                        <FileText className="w-4 h-4 text-slate-400" />
                      )}
                      {f.name}
                    </span>
                    <span className="font-mono text-slate-400">
                      {f.type === 'file' && f.size !== undefined ? `${f.size} B` : f.type}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {fileContent && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {fileContent.path}
                </div>
                <pre className="p-4 text-xs font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-96 whitespace-pre-wrap">
                  {fileContent.content}
                </pre>
              </div>
            )}
          </div>

          {/* Right Column: Search, Commits & Issues */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={runSearch}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Search Code in Repo
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Keyword or symbol..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  Search
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {searchResults.map((item) => (
                    <a
                      key={item.path}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block font-mono text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
                    >
                      {item.path}
                    </a>
                  ))}
                </div>
              )}
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <GitCommit className="w-4 h-4 text-slate-400" />
                Recent Commits
              </div>
              <div className="space-y-2.5">
                {commits.map((c) => (
                  <a
                    key={c.sha}
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg p-1.5 -mx-1.5"
                  >
                    <div className="font-medium text-slate-800 dark:text-slate-200 line-clamp-1">
                      {c.message}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {c.sha} · {c.author}
                    </div>
                  </a>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Open Issues & Pull Requests
              </div>
              {issues.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No open issues found.
                </p>
              ) : (
                <div className="space-y-2">
                  {issues.map((iss) => (
                    <a
                      key={iss.number}
                      href={iss.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-xs hover:underline text-slate-700 dark:text-slate-300"
                    >
                      <span className="font-mono text-slate-500">#{iss.number}</span>{' '}
                      {iss.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
