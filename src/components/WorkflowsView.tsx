import React, { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  CheckCircle2,
  GitMerge,
  Loader2,
  Play,
  Plus,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  AgentProfile,
  GithubWorkspaceConfig,
  KnowledgeDoc,
  McpServerConfig,
  PluginDefinition,
  ProviderConfig,
  WorkflowDefinition,
  WorkflowStep,
} from '../types';
import { CodeBlockRenderer } from './CodeBlockRenderer';
import { CustomDropdown } from './CustomDropdown';

interface WorkflowsViewProps {
  workflows: WorkflowDefinition[];
  onSaveWorkflows: (workflows: WorkflowDefinition[]) => void;
  agents: AgentProfile[];
  providers: ProviderConfig[];
  plugins: PluginDefinition[];
  mcpServers: McpServerConfig[];
  github: GithubWorkspaceConfig;
  kvMemory: Record<string, string>;
  knowledgeDocs: KnowledgeDoc[];
  onSendResultToChat: (title: string, finalOutput: string) => void;
}

interface StepRunState {
  stepId: string;
  title: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  output: string;
  toolsUsed: string[];
  error?: string;
}

export const WorkflowsView: React.FC<WorkflowsViewProps> = ({
  workflows,
  onSaveWorkflows,
  agents,
  providers,
  plugins,
  mcpServers,
  github,
  kvMemory,
  knowledgeDocs,
  onSendResultToChat,
}) => {
  const [selectedId, setSelectedId] = useState<string>(workflows[0]?.id || '');
  const [topicInput, setTopicInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [stepStates, setStepStates] = useState<StepRunState[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const selectedWorkflow =
    workflows.find((w) => w.id === selectedId) || workflows[0];

  const updateWorkflow = (updated: WorkflowDefinition) => {
    onSaveWorkflows(workflows.map((w) => (w.id === updated.id ? updated : w)));
  };

  const handleCreateWorkflow = () => {
    const id = `wf_${Date.now()}`;
    const created: WorkflowDefinition = {
      id,
      name: `Custom Pipeline ${workflows.length + 1}`,
      description: 'Multi-step sequential agent pipeline',
      createdAt: new Date().toISOString(),
      steps: [
        {
          id: `st_${Date.now()}_1`,
          title: 'Step 1: Analyze',
          agentId: agents[0]?.id || '',
          promptTemplate: 'Analyze the following task and gather key facts:\n\n{{input}}',
        },
        {
          id: `st_${Date.now()}_2`,
          title: 'Step 2: Deliver Output',
          agentId: agents[0]?.id || '',
          promptTemplate: 'Based on Step 1 output, produce the final deliverable:\n\n{{prev}}',
        },
      ],
    };
    onSaveWorkflows([created, ...workflows]);
    setSelectedId(id);
  };

  const runWorkflow = async () => {
    if (!selectedWorkflow || !topicInput.trim() || isRunning) return;
    setIsRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const initial: StepRunState[] = selectedWorkflow.steps.map((s) => ({
      stepId: s.id,
      title: s.title,
      status: 'pending',
      output: '',
      toolsUsed: [],
    }));
    setStepStates(initial);

    let prevOutput = '';
    const activeDocs = knowledgeDocs
      .filter((d) => d.enabled)
      .map((d) => ({ id: d.id, title: d.title, chunks: d.chunks }));

    try {
      for (let i = 0; i < selectedWorkflow.steps.length; i++) {
        if (controller.signal.aborted) break;
        const step = selectedWorkflow.steps[i];
        const agent = agents.find((a) => a.id === step.agentId) || agents[0];
        const provider =
          providers.find((p) => p.id === agent.providerId) || providers[0];

        setStepStates((prev) =>
          prev.map((st, idx) =>
            idx === i ? { ...st, status: 'running', output: '' } : st
          )
        );

        const prompt = step.promptTemplate
          .replace(/\{\{input\}\}/g, topicInput.trim())
          .replace(/\{\{prev\}\}/g, prevOutput || topicInput.trim());

        const res = await fetch('/api/agent/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: [{ role: 'user', content: prompt }],
            agent,
            provider,
            plugins,
            mcpServers,
            github,
            kvMemory,
            knowledgeDocs: activeDocs,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Step ${i + 1} failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let stepText = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            let evName = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) evName = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            try {
              const payload = JSON.parse(dataStr) as Record<string, unknown>;
              if (evName === 'text' && typeof payload.text === 'string') {
                stepText += payload.text;
                setStepStates((prev) =>
                  prev.map((st, idx) =>
                    idx === i ? { ...st, output: stepText } : st
                  )
                );
              } else if (evName === 'tool_start' && typeof payload.name === 'string') {
                const toolName = payload.name;
                setStepStates((prev) =>
                  prev.map((st, idx) =>
                    idx === i && !st.toolsUsed.includes(toolName)
                      ? { ...st, toolsUsed: [...st.toolsUsed, toolName] }
                      : st
                  )
                );
              } else if (evName === 'error') {
                throw new Error(String(payload.message || 'Step error'));
              }
            } catch (e) {
              if (e instanceof Error && e.message !== 'Unexpected end of JSON input') {
                throw e;
              }
            }
          }
        }

        prevOutput = stepText;
        setStepStates((prev) =>
          prev.map((st, idx) =>
            idx === i ? { ...st, status: 'completed' } : st
          )
        );
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Workflow failed';
        setStepStates((prev) =>
          prev.map((st) =>
            st.status === 'running' ? { ...st, status: 'error', error: msg } : st
          )
        );
      }
    } finally {
      abortRef.current = null;
      setIsRunning(false);
    }
  };

  const stopWorkflow = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
  };

  const finalOutput = stepStates[stepStates.length - 1]?.output || '';

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <GitMerge className="w-5 h-5 text-blue-500" />
              Multi-Step Agent Workflows
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Chain multiple Agents sequentially where each step automatically passes its verified output (<code className="font-mono">{'{{prev}}'}</code>) to the next step.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateWorkflow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Workflow
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Workflow List */}
          <div className="space-y-2">
            {workflows.map((wf) => (
              <div
                key={wf.id}
                onClick={() => !isRunning && setSelectedId(wf.id)}
                className={`rounded-xl border p-3.5 cursor-pointer transition-colors ${
                  selectedWorkflow?.id === wf.id
                    ? 'border-blue-500 bg-blue-600/5'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] hover:border-slate-400 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {wf.name}
                  </span>
                  {workflows.length > 1 && !isRunning && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = workflows.filter((x) => x.id !== wf.id);
                        onSaveWorkflows(next);
                        if (selectedId === wf.id) setSelectedId(next[0]?.id || '');
                      }}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  {wf.description}
                </p>
                <div className="mt-2 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                  {wf.steps.length} chained steps
                </div>
              </div>
            ))}
          </div>

          {/* Workflow Runner & Step Editor */}
          {selectedWorkflow && (
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
                <input
                  type="text"
                  value={selectedWorkflow.name}
                  onChange={(e) =>
                    updateWorkflow({ ...selectedWorkflow, name: e.target.value })
                  }
                  className="w-full bg-transparent text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none border-b border-transparent focus:border-blue-500 pb-0.5"
                />

                <div className="space-y-2.5">
                  {selectedWorkflow.steps.map((step, idx) => (
                    <div
                      key={step.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-blue-600 dark:text-blue-400">
                          Step {idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <CustomDropdown
                            value={step.agentId}
                            options={agents.map((a) => ({
                              value: a.id,
                              label: a.name,
                            }))}
                            onChange={(val) => {
                              const nextSteps = selectedWorkflow.steps.map((s) =>
                                s.id === step.id ? { ...s, agentId: val } : s
                              );
                              updateWorkflow({ ...selectedWorkflow, steps: nextSteps });
                            }}
                            searchable={false}
                            triggerClassName="py-1 px-2 text-[11px]"
                          />
                          {selectedWorkflow.steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextSteps = selectedWorkflow.steps.filter(
                                  (s) => s.id !== step.id
                                );
                                updateWorkflow({ ...selectedWorkflow, steps: nextSteps });
                              }}
                              className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="text"
                        value={step.title}
                        onChange={(e) => {
                          const nextSteps: WorkflowStep[] = selectedWorkflow.steps.map((s) =>
                            s.id === step.id ? { ...s, title: e.target.value } : s
                          );
                          updateWorkflow({ ...selectedWorkflow, steps: nextSteps });
                        }}
                        className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <textarea
                        rows={2}
                        value={step.promptTemplate}
                        onChange={(e) => {
                          const nextSteps: WorkflowStep[] = selectedWorkflow.steps.map((s) =>
                            s.id === step.id
                              ? { ...s, promptTemplate: e.target.value }
                              : s
                          );
                          updateWorkflow({ ...selectedWorkflow, steps: nextSteps });
                        }}
                        className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const nextStep: WorkflowStep = {
                        id: `st_${Date.now()}`,
                        title: `Step ${selectedWorkflow.steps.length + 1}`,
                        agentId: agents[0]?.id || '',
                        promptTemplate: 'Refine and improve the previous output:\n\n{{prev}}',
                      };
                      updateWorkflow({
                        ...selectedWorkflow,
                        steps: [...selectedWorkflow.steps, nextStep],
                      });
                    }}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    + Add Pipeline Step
                  </button>
                </div>

                {/* Launch Input */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <textarea
                    rows={2}
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    placeholder="Enter your task, repo name (e.g. HaruZaki-Natari/Agent-Haru), or research topic..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {isRunning ? (
                      <button
                        type="button"
                        onClick={stopWorkflow}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        Stop Pipeline
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={runWorkflow}
                        disabled={!topicInput.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Run {selectedWorkflow.steps.length}-Step Pipeline
                      </button>
                    )}

                    {finalOutput && !isRunning && (
                      <button
                        type="button"
                        onClick={() =>
                          onSendResultToChat(
                            `${selectedWorkflow.name}: ${topicInput.slice(0, 30)}`,
                            finalOutput
                          )
                        }
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Continue in Chat
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Live Step Execution Output */}
              {stepStates.length > 0 && (
                <div className="space-y-3">
                  {stepStates.map((st, idx) => (
                    <div
                      key={st.stepId}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                          {st.status === 'running' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                          ) : st.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          ) : null}
                          Step {idx + 1}: {st.title}
                        </span>
                        {st.toolsUsed.length > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                            <Wrench className="w-3 h-3" />
                            {st.toolsUsed.join(', ')}
                          </span>
                        )}
                      </div>
                      {st.error && (
                        <div className="text-xs text-red-500">{st.error}</div>
                      )}
                      {st.output && (
                        <div className="prose prose-sm dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 break-words">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{ code: CodeBlockRenderer }}
                          >
                            {st.output}
                          </ReactMarkdown>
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
    </div>
  );
};
