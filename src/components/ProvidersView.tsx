import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Gauge,
  Loader2,
  Plus,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { PROVIDER_TEMPLATES } from '../data/defaults';
import { ProviderConfig, ProviderType, ThinkingLevel } from '../types';

interface ProvidersViewProps {
  providers: ProviderConfig[];
  onSaveProvider: (provider: ProviderConfig) => void;
  onAddProvider: (provider: ProviderConfig) => void;
  onDeleteProvider: (id: string) => void;
}

export const ProvidersView: React.FC<ProvidersViewProps> = ({
  providers,
  onSaveProvider,
  onAddProvider,
  onDeleteProvider,
}) => {
  const [selectedId, setSelectedId] = useState<string>(providers[0]?.id || '');
  const [showKey, setShowKey] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);

  const selected = providers.find((p) => p.id === selectedId) || providers[0];

  const handleAddTemplate = (tpl: Omit<ProviderConfig, 'id'>) => {
    const id = `prov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const next: ProviderConfig = { ...tpl, id };
    onAddProvider(next);
    setSelectedId(id);
  };

  const runBenchmark = async (provider: ProviderConfig) => {
    setTestingId(provider.id);
    try {
      const res = await fetch('/api/providers/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const result = await res.json();
      onSaveProvider({ ...provider, lastBenchmark: result });
    } catch (err) {
      onSaveProvider({
        ...provider,
        lastBenchmark: {
          ok: false,
          ttftMs: 0,
          totalMs: 0,
          testedAt: new Date().toISOString(),
          error: err instanceof Error ? err.message : 'Benchmark failed',
        },
      });
    } finally {
      setTestingId(null);
    }
  };

  const runBenchmarkAll = async () => {
    setTestingAll(true);
    await Promise.all(providers.map((p) => runBenchmark(p)));
    setTestingAll(false);
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              Providers & API Acceleration
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Use built-in Gemini server proxy or add your own OpenAI, Groq, DeepSeek, Anthropic, OpenRouter, or custom HTTP endpoints with live latency benchmarking and automatic failover.
            </p>
          </div>
          <button
            onClick={runBenchmarkAll}
            disabled={testingAll}
            type="button"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {testingAll ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Gauge className="w-3.5 h-3.5" />
            )}
            Benchmark All Providers
          </button>
        </div>

        {/* Quick-Add Templates */}
        <div className="border-t border-b border-slate-200 dark:border-slate-800 py-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2.5">
            Create Custom Provider from Template
          </div>
          <div className="flex flex-wrap gap-2">
            {PROVIDER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.name}
                type="button"
                onClick={() => handleAddTemplate(tpl)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131D] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {tpl.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Provider List */}
          <div className="lg:col-span-5 space-y-2">
            {providers.map((p) => {
              const active = p.id === selected?.id;
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-600 bg-blue-600/5 dark:bg-blue-600/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {p.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                        {p.type} · {p.model}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          runBenchmark(p);
                        }}
                        className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {testingId === p.id ? 'Testing...' : 'Ping'}
                      </button>
                      {!p.isDefault && providers.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteProvider(p.id);
                          }}
                          className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                          title="Delete provider"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {p.lastBenchmark && (
                    <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center gap-2 text-xs font-mono">
                      {p.lastBenchmark.ok ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          <span className="text-emerald-600 dark:text-emerald-400">
                            TTFT {p.lastBenchmark.ttftMs}ms · Total {p.lastBenchmark.totalMs}ms
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          <span className="text-red-500 truncate">
                            {p.lastBenchmark.error || 'Failed'}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Provider Editor */}
          {selected && (
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Configure: {selected.name}
                </h2>
                <button
                  type="button"
                  onClick={() => runBenchmark(selected)}
                  disabled={testingId === selected.id}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" />
                  {testingId === selected.id ? 'Benchmarking...' : 'Run Speed Test'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Provider Display Name
                  </label>
                  <input
                    type="text"
                    value={selected.name}
                    onChange={(e) =>
                      onSaveProvider({ ...selected, name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Protocol Type
                  </label>
                  <select
                    value={selected.type}
                    onChange={(e) =>
                      onSaveProvider({
                        ...selected,
                        type: e.target.value as ProviderType,
                      })
                    }
                    disabled={selected.type === 'gemini_builtin'}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    <option value="gemini_builtin">Gemini Built-in Server Proxy</option>
                    <option value="gemini_custom">Google Gemini (Custom Key)</option>
                    <option value="openai_compatible">OpenAI-Compatible (/chat/completions)</option>
                    <option value="anthropic">Anthropic (/v1/messages)</option>
                    <option value="custom_http">Custom HTTP JSON</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Model ID
                  </label>
                  <input
                    type="text"
                    value={selected.model}
                    onChange={(e) =>
                      onSaveProvider({ ...selected, model: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>

                {selected.type !== 'gemini_builtin' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Base URL / Endpoint
                    </label>
                    <input
                      type="text"
                      value={selected.baseUrl}
                      onChange={(e) =>
                        onSaveProvider({ ...selected, baseUrl: e.target.value })
                      }
                      placeholder="https://api.openai.com/v1"
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {selected.type === 'gemini_builtin' ? (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 text-xs text-slate-600 dark:text-slate-300">
                  Uses the server-managed Gemini API key automatically via Interactions API streaming. No manual key entry required.
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Your Provider API Key (stored locally in your browser, proxied per-request via server)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={selected.apiKey || ''}
                      onChange={(e) =>
                        onSaveProvider({ ...selected, apiKey: e.target.value })
                      }
                      placeholder="sk-..."
                      autoComplete="off"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                {(selected.type === 'gemini_builtin' || selected.type === 'gemini_custom') && (
                  <div>
                    <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Thinking Depth
                    </label>
                    <select
                      value={selected.thinkingLevel || 'low'}
                      onChange={(e) =>
                        onSaveProvider({
                          ...selected,
                          thinkingLevel: e.target.value as ThinkingLevel,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="minimal">minimal (Fastest)</option>
                      <option value="low">low</option>
                      <option value="medium">medium</option>
                      <option value="high">high</option>
                      <option value="xhigh">xhigh (Max)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={5000}
                    max={120000}
                    step={1000}
                    value={selected.timeoutMs || 30000}
                    onChange={(e) =>
                      onSaveProvider({
                        ...selected,
                        timeoutMs: Number(e.target.value) || 30000,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Auto-Failover Provider
                  </label>
                  <select
                    value={selected.fallbackProviderId || ''}
                    onChange={(e) =>
                      onSaveProvider({
                        ...selected,
                        fallbackProviderId: e.target.value || undefined,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None</option>
                    {providers
                      .filter((p) => p.id !== selected.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {(selected.type === 'gemini_builtin' || selected.type === 'gemini_custom') && (
                <div className="flex flex-wrap gap-5 pt-2 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selected.enableGoogleSearch)}
                      onChange={(e) =>
                        onSaveProvider({
                          ...selected,
                          enableGoogleSearch: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    Enable Google Search Grounding
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(selected.enableUrlContext)}
                      onChange={(e) =>
                        onSaveProvider({
                          ...selected,
                          enableUrlContext: e.target.checked,
                        })
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    Enable URL Context Reader
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
