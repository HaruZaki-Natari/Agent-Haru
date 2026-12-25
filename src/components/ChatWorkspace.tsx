import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AppWindow,
  AudioLines,
  BookOpen,
  Bot,
  Braces,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns2,
  Command,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Film,
  Flame,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Laptop,
  Link2,
  Loader2,
  Mic,
  Moon,
  PanelLeftOpen,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Radio,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Slash,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Volume2,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { SLASH_COMMANDS, SYSTEM_PROMPT_PRESETS } from '../data/prompts';
import {
  AgentProfile,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  CitationItem,
  CompareBranch,
  GithubWorkspaceConfig,
  KnowledgeDoc,
  McpServerConfig,
  PluginDefinition,
  ProviderConfig,
  RemoteWorkstationConfig,
  RunMetrics,
  ThinkingLevel,
  ToolExecutionTrace,
} from '../types';
import { fileToChatAttachment, formatBytes } from '../utils/attachments';
import { SettingsPanelType } from './ChatSidebar';
import { CodeBlockRenderer, CodeStudioContext } from './CodeBlockRenderer';
import { CustomDropdown, DropdownOption } from './CustomDropdown';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatWorkspaceProps {
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  thread: ChatThread;
  onUpdateThread: (updater: (t: ChatThread) => ChatThread) => void;
  agents: AgentProfile[];
  onSaveAgent: (agent: AgentProfile) => void;
  onCreateAgent: () => void;
  providers: ProviderConfig[];
  plugins: PluginDefinition[];
  mcpServers: McpServerConfig[];
  github: GithubWorkspaceConfig;
  kvMemory: Record<string, string>;
  onSaveKvMemory: (mem: Record<string, string>) => void;
  knowledgeDocs: KnowledgeDoc[];
  remoteWorkstation: RemoteWorkstationConfig;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSettingsPanel: (panel: SettingsPanelType) => void;
  onOpenCommandPalette: () => void;
  onOpenInAppStudio: (code: string, lang: string) => void;
}

const QUICK_STARTERS = [
  {
    title: 'Web + Live Data',
    prompt: 'Check live Bitcoin price and USD/THB exchange rate using your tools.',
  },
  {
    title: 'Build Live UI Artifact',
    prompt:
      'Create a single-file interactive HTML + CSS + JS pomodoro timer widget with clean modern design.',
  },
  {
    title: 'Inspect GitHub Repo',
    prompt:
      'Inspect HaruZaki-Natari/Agent-Haru repository files and recent commits on GitHub.',
  },
  {
    title: 'Run Code Sandbox',
    prompt:
      'Write and execute a JavaScript benchmark in code_sandbox to compute prime numbers under 500.',
  },
];

const THINKING_OPTIONS: DropdownOption[] = [
  {
    value: 'minimal',
    label: 'Minimal',
    sublabel: 'Instant latency · minimal thinking',
    icon: <Zap className="w-3.5 h-3.5 text-amber-500" />,
  },
  {
    value: 'low',
    label: 'Low',
    sublabel: 'Fast light reasoning',
    icon: <Brain className="w-3.5 h-3.5 text-sky-500" />,
  },
  {
    value: 'medium',
    label: 'Medium',
    sublabel: 'Balanced depth & speed',
    icon: <Brain className="w-3.5 h-3.5 text-blue-500" />,
  },
  {
    value: 'high',
    label: 'High',
    sublabel: 'Deep multi-step reasoning',
    icon: <Brain className="w-3.5 h-3.5 text-indigo-500" />,
  },
  {
    value: 'xhigh',
    label: 'Max (xHigh)',
    sublabel: 'Maximum reasoning depth',
    icon: <Flame className="w-3.5 h-3.5 text-rose-500" />,
  },
];

const STYLE_OPTIONS: DropdownOption[] = [
  { value: '0.1', label: 'Precise (0.1)', sublabel: 'Deterministic & factual' },
  { value: '0.5', label: 'Balanced (0.5)', sublabel: 'Natural & structured' },
  { value: '0.9', label: 'Creative (0.9)', sublabel: 'Expressive & exploratory' },
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  sidebarOpen,
  onOpenSidebar,
  thread,
  onUpdateThread,
  agents,
  onSaveAgent,
  onCreateAgent,
  providers,
  plugins,
  mcpServers,
  github,
  kvMemory,
  onSaveKvMemory,
  knowledgeDocs,
  remoteWorkstation,
  darkMode,
  onToggleDarkMode,
  onOpenSettingsPanel,
  onOpenCommandPalette,
  onOpenInAppStudio,
}) => {
  const activeAgent = agents.find((a) => a.id === thread.agentId) || agents[0];
  const activeProviderId = thread.providerId || activeAgent.providerId;
  const activeProvider =
    providers.find((p) => p.id === activeProviderId) || providers[0];
  const fallbackProvider = activeProvider?.fallbackProviderId
    ? providers.find((p) => p.id === activeProvider.fallbackProviderId)
    : undefined;

  const effectiveThinking: ThinkingLevel =
    thread.thinkingLevel ||
    activeProvider?.thinkingLevel ||
    (activeAgent.turboMode ? 'minimal' : 'medium');
  const webSearchEnabled =
    thread.webSearchEnabled ?? Boolean(activeProvider?.enableGoogleSearch);
  const urlContextEnabled =
    thread.urlContextEnabled ?? Boolean(activeProvider?.enableUrlContext);
  const effectiveTemperature =
    thread.temperature ?? activeProvider?.temperature ?? 0.5;

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [showAgentDrawer, setShowAgentDrawer] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareProviderId, setCompareProviderId] = useState<string>(
    providers[1]?.id || providers[0]?.id || ''
  );
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; name: string } | null>(
    null
  );
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [newFactInput, setNewFactInput] = useState('');
  const [kvKeyInput, setKvKeyInput] = useState('');
  const [kvValInput, setKvValInput] = useState('');
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [requireApproval, setRequireApproval] = useState(false);
  const [pendingApproval, setPendingApproval] = useState<{
    runId: string;
    callId: string;
    toolName: string;
    args: Record<string, unknown>;
  } | null>(null);
  const [approvalNote, setApprovalNote] = useState('');
  const [showGetCodeModal, setShowGetCodeModal] = useState(false);
  const [sdkLang, setSdkLang] = useState<'typescript' | 'python' | 'curl'>('typescript');
  const [copiedSdk, setCopiedSdk] = useState(false);

  // Voice recording & live speech dictation state
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const abortControllersRef = useRef<AbortController[]>([]);
  const activeAssistantMsgIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread.messages, isStreaming]);

  useEffect(() => {
    if (!providers.some((p) => p.id === compareProviderId)) {
      setCompareProviderId(providers[1]?.id || providers[0]?.id || '');
    }
  }, [providers, compareProviderId]);

  const handleFiles = async (fileList: FileList | File[]) => {
    setAttachError(null);
    const files = Array.from(fileList);
    for (const f of files) {
      try {
        const att = await fileToChatAttachment(f);
        setAttachments((prev) => [...prev, att]);
      } catch (err) {
        setAttachError(err instanceof Error ? err.message : 'Could not attach file');
      }
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: mimeType });
        const ext = mimeType.includes('webm') ? 'webm' : 'm4a';
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType });
        await handleFiles([file]);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setAttachError('Microphone access denied or unavailable in this browser.');
    }
  };

  const toggleDictation = () => {
    if (isDictating) {
      speechRecRef.current?.stop();
      setIsDictating(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        continuous: boolean;
        interimResults: boolean;
        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) {
      setAttachError('Live speech dictation is not supported in this browser; use Voice Note instead.');
      return;
    }
    const rec = new Rec();
    rec.lang = navigator.language || 'th-TH';
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal !== false && res[0]?.transcript) {
          parts.push(res[0].transcript);
        }
      }
      const chunk = parts[parts.length - 1];
      if (chunk) {
        setInput((prev) => (prev ? `${prev} ${chunk}` : chunk));
      }
    };
    rec.onerror = () => setIsDictating(false);
    rec.onend = () => setIsDictating(false);
    speechRecRef.current = rec;
    rec.start();
    setIsDictating(true);
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await handleFiles(files);
    }
  };

  const streamSingleProvider = async (
    historyForApi: Array<{
      role: 'user' | 'assistant';
      content: string;
      attachments?: ChatAttachment[];
    }>,
    provider: ProviderConfig,
    controller: AbortController,
    onEvent: (event: string, data: Record<string, unknown>) => void
  ) => {
    const res = await fetch('/api/agent/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: historyForApi,
        agent: activeAgent,
        provider,
        fallbackProvider:
          provider.id === activeProvider.id ? fallbackProvider : undefined,
        plugins,
        mcpServers,
        github,
        kvMemory,
        knowledgeDocs: knowledgeDocs
          .filter((d) => d.enabled)
          .map((d) => ({ id: d.id, title: d.title, chunks: d.chunks })),
        remoteWorkstation: remoteWorkstation.enabled ? remoteWorkstation : undefined,
        chatOptions: {
          thinkingLevel: effectiveThinking,
          webSearchEnabled,
          urlContextEnabled,
          temperature: effectiveTemperature,
          responseFormat: thread.responseFormat,
          pinnedFacts: thread.pinnedFacts || [],
          requireApproval,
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
          onEvent(evName, payload);
        } catch {
          // ignore malformed SSE JSON
        }
      }
    }
  };

  const stopGeneration = () => {
    abortControllersRef.current.forEach((c) => c.abort());
    abortControllersRef.current = [];
    const stoppedId = activeAssistantMsgIdRef.current;
    if (stoppedId) {
      onUpdateThread((t) => ({
        ...t,
        messages: t.messages.map((m) =>
          m.id === stoppedId
            ? {
                ...m,
                stopped: true,
                toolTraces: m.toolTraces?.map((tr) =>
                  tr.status === 'running' ? { ...tr, status: 'error' } : tr
                ),
                compareBranches: m.compareBranches?.map((b) => ({
                  ...b,
                  isStreaming: false,
                })),
              }
            : m
        ),
      }));
    }
    setPendingApproval(null);
    setApprovalNote('');
    setIsStreaming(false);
  };

  const submitToolApproval = async (approved: boolean) => {
    if (!pendingApproval) return;
    const current = pendingApproval;
    const note = approvalNote.trim() || undefined;
    setPendingApproval(null);
    setApprovalNote('');
    try {
      await fetch('/api/agent/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId: current.runId,
          callId: current.callId,
          approved,
          note,
        }),
      });
    } catch {
      // ignore if stream already terminated
    }
  };

  const runPrompt = async (
    textToSend: string,
    attsToSend: ChatAttachment[],
    existingMessagesOverride?: ChatMessage[]
  ) => {
    if (
      (!textToSend.trim() && attsToSend.length === 0) ||
      isStreaming ||
      !activeProvider
    ) {
      return;
    }

    const baseMessages = existingMessagesOverride ?? thread.messages;
    const isFirstTurn = baseMessages.length === 0;

    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: textToSend.trim(),
      attachments: attsToSend.length > 0 ? attsToSend : undefined,
      createdAt: new Date().toISOString(),
    };

    const assistantMsgId = `msg_${Date.now()}_a`;
    activeAssistantMsgIdRef.current = assistantMsgId;

    const secondaryProvider =
      compareMode && compareProviderId && compareProviderId !== activeProvider.id
        ? providers.find((p) => p.id === compareProviderId)
        : undefined;

    const initialAssistant: ChatMessage = secondaryProvider
      ? {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          compareBranches: [
            {
              providerId: activeProvider.id,
              providerName: activeProvider.name,
              model: activeProvider.model,
              content: '',
              thought: '',
              toolTraces: [],
              citations: [],
              isStreaming: true,
            },
            {
              providerId: secondaryProvider.id,
              providerName: secondaryProvider.name,
              model: secondaryProvider.model,
              content: '',
              thought: '',
              toolTraces: [],
              citations: [],
              isStreaming: true,
            },
          ],
          createdAt: new Date().toISOString(),
        }
      : {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          thought: '',
          toolTraces: [],
          citations: [],
          createdAt: new Date().toISOString(),
        };

    const nextTitle = isFirstTurn
      ? (textToSend.trim() || attsToSend[0]?.name || 'New Chat').slice(0, 42)
      : thread.title;

    onUpdateThread((t) => ({
      ...t,
      title: nextTitle,
      updatedAt: new Date().toISOString(),
      messages: [...baseMessages, userMsg, initialAssistant],
    }));

    if (!existingMessagesOverride) {
      setInput('');
      setAttachments([]);
    }
    setShowSlashMenu(false);
    setIsStreaming(true);

    const historyForApi = [...baseMessages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
      attachments: m.attachments,
    }));

    const patchAssistant = (updater: (m: ChatMessage) => ChatMessage) => {
      onUpdateThread((t) => ({
        ...t,
        updatedAt: new Date().toISOString(),
        messages: t.messages.map((m) => (m.id === assistantMsgId ? updater(m) : m)),
      }));
    };

    if (secondaryProvider) {
      const c1 = new AbortController();
      const c2 = new AbortController();
      abortControllersRef.current = [c1, c2];

      const runBranch = async (
        prov: ProviderConfig,
        idx: number,
        ctrl: AbortController
      ) => {
        const patchBranch = (fn: (b: CompareBranch) => CompareBranch) => {
          patchAssistant((m) => ({
            ...m,
            compareBranches: (m.compareBranches || []).map((b, i) =>
              i === idx ? fn(b) : b
            ),
          }));
        };
        try {
          await streamSingleProvider(historyForApi, prov, ctrl, (evName, payload) => {
            if (evName === 'text' && typeof payload.text === 'string') {
              patchBranch((b) => ({ ...b, content: b.content + payload.text }));
            } else if (evName === 'thought' && typeof payload.text === 'string') {
              patchBranch((b) => ({
                ...b,
                thought: (b.thought || '') + payload.text,
              }));
            } else if (evName === 'tool_start') {
              const trace: ToolExecutionTrace = {
                id: String(payload.id),
                name: String(payload.name),
                args: (payload.args as Record<string, unknown>) || {},
                status: 'running',
              };
              patchBranch((b) => ({
                ...b,
                toolTraces: [...(b.toolTraces || []), trace],
              }));
            } else if (evName === 'tool_result') {
              patchBranch((b) => ({
                ...b,
                toolTraces: (b.toolTraces || []).map((tr) =>
                  tr.id === String(payload.id)
                    ? {
                        ...tr,
                        result: payload.result,
                        ok: Boolean(payload.ok),
                        durationMs: Number(payload.durationMs || 0),
                        status: payload.ok ? 'completed' : 'error',
                      }
                    : tr
                ),
              }));
            } else if (evName === 'metrics') {
              patchBranch((b) => ({
                ...b,
                metrics: payload as unknown as RunMetrics,
              }));
            } else if (evName === 'error') {
              patchBranch((b) => ({
                ...b,
                error: String(payload.message || 'Error'),
              }));
            }
          });
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            patchBranch((b) => ({
              ...b,
              error: err instanceof Error ? err.message : 'Request failed',
            }));
          }
        } finally {
          patchBranch((b) => ({ ...b, isStreaming: false }));
        }
      };

      await Promise.all([
        runBranch(activeProvider, 0, c1),
        runBranch(secondaryProvider, 1, c2),
      ]);
      abortControllersRef.current = [];
      activeAssistantMsgIdRef.current = null;
      setIsStreaming(false);
    } else {
      const c1 = new AbortController();
      abortControllersRef.current = [c1];
      try {
        await streamSingleProvider(
          historyForApi,
          activeProvider,
          c1,
          (evName, payload) => {
            if (evName === 'text' && typeof payload.text === 'string') {
              patchAssistant((m) => ({ ...m, content: m.content + payload.text }));
            } else if (evName === 'thought' && typeof payload.text === 'string') {
              patchAssistant((m) => ({
                ...m,
                thought: (m.thought || '') + payload.text,
              }));
            } else if (evName === 'tool_start') {
              const trace: ToolExecutionTrace = {
                id: String(payload.id),
                name: String(payload.name),
                args: (payload.args as Record<string, unknown>) || {},
                status: 'running',
              };
              patchAssistant((m) => ({
                ...m,
                toolTraces: [...(m.toolTraces || []), trace],
              }));
            } else if (evName === 'tool_result') {
              patchAssistant((m) => ({
                ...m,
                toolTraces: (m.toolTraces || []).map((tr) =>
                  tr.id === String(payload.id)
                    ? {
                        ...tr,
                        result: payload.result,
                        ok: Boolean(payload.ok),
                        durationMs: Number(payload.durationMs || 0),
                        status: payload.ok ? 'completed' : 'error',
                      }
                    : tr
                ),
              }));
            } else if (evName === 'citations' && Array.isArray(payload.citations)) {
              patchAssistant((m) => ({
                ...m,
                citations: payload.citations as CitationItem[],
              }));
            } else if (
              evName === 'memory_update' &&
              payload.memory &&
              typeof payload.memory === 'object'
            ) {
              onSaveKvMemory(payload.memory as Record<string, string>);
            } else if (evName === 'approval_required') {
              const reqInfo = {
                runId: String(payload.runId || ''),
                callId: String(payload.callId || ''),
                toolName: String(payload.toolName || ''),
                args: (payload.args as Record<string, unknown>) || {},
              };
              setPendingApproval(reqInfo);
              if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'granted' &&
                document.hidden
              ) {
                new Notification('Agent Haru · Approval Required', {
                  body: `Approve ${reqInfo.toolName} to continue?`,
                });
              }
            } else if (evName === 'metrics') {
              patchAssistant((m) => {
                if (autoSpeak && m.content) {
                  speakText(m.id, m.content);
                }
                return {
                  ...m,
                  metrics: payload as unknown as RunMetrics,
                };
              });
            } else if (evName === 'error') {
              patchAssistant((m) => ({
                ...m,
                error: String(payload.message || 'Unknown error'),
              }));
            }
          }
        );
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          patchAssistant((m) => ({
            ...m,
            error: err instanceof Error ? err.message : 'Connection failed',
          }));
        }
      } finally {
        abortControllersRef.current = [];
        activeAssistantMsgIdRef.current = null;
        setPendingApproval(null);
        setApprovalNote('');
        setIsStreaming(false);
      }
    }
  };

  const regenerateMessage = (assistantMsgIndex: number) => {
    if (isStreaming) return;
    const prevUser = [...thread.messages.slice(0, assistantMsgIndex)]
      .reverse()
      .find((m) => m.role === 'user');
    if (!prevUser) return;
    const idxOfUser = thread.messages.findIndex((m) => m.id === prevUser.id);
    const trimmed = thread.messages.slice(0, idxOfUser);
    runPrompt(prevUser.content, prevUser.attachments || [], trimmed);
  };

  const saveEditedUserMessage = (msgIdx: number, originalMsg: ChatMessage) => {
    if (!editingContent.trim() || isStreaming) return;
    const trimmed = thread.messages.slice(0, msgIdx);
    setEditingMsgId(null);
    runPrompt(editingContent, originalMsg.attachments || [], trimmed);
  };

  const deleteMessage = (msgId: string) => {
    if (isStreaming) return;
    onUpdateThread((t) => ({
      ...t,
      messages: t.messages.filter((m) => m.id !== msgId),
    }));
  };

  const pinTextToMemory = (text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!clean) return;
    onUpdateThread((t) => {
      const existing = t.pinnedFacts || [];
      if (existing.includes(clean)) return t;
      return { ...t, pinnedFacts: [...existing, clean] };
    });
  };

  const exportMarkdown = () => {
    const lines = [
      `# ${thread.title}`,
      `Agent: ${activeAgent.name} | Model: ${activeProvider?.model}`,
      '',
    ];
    for (const m of thread.messages) {
      lines.push(`## ${m.role === 'user' ? 'User' : 'Assistant'}`);
      if (m.content) lines.push(m.content);
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${thread.title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'chat'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const speakText = (msgId: string, text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#`*]/g, ''));
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const copyMessage = async (msgId: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 1500);
  };

  const agentOptions: DropdownOption[] = agents.map((ag) => ({
    value: ag.id,
    label: ag.name,
    sublabel: ag.role,
    meta: ag.turboMode ? 'Turbo' : 'Pro',
    icon: <Bot className="w-3.5 h-3.5 text-blue-500" />,
  }));

  const providerOptions: DropdownOption[] = providers.map((p) => ({
    value: p.id,
    label: p.name,
    sublabel: p.model,
    meta: p.lastBenchmark?.ok ? `${p.lastBenchmark.ttftMs}ms` : undefined,
    icon: <Cpu className="w-3.5 h-3.5 text-emerald-500" />,
  }));

  const renderToolTraces = (traces?: ToolExecutionTrace[]) => {
    if (!traces || traces.length === 0) return null;
    return (
      <div className="space-y-1.5">
        {traces.map((trace) => {
          const isOpen = !!expandedTraces[trace.id];
          return (
            <div
              key={trace.id}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] overflow-hidden"
            >
              <button
                type="button"
                onClick={() =>
                  setExpandedTraces((p) => ({ ...p, [trace.id]: !p[trace.id] }))
                }
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {trace.status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500 shrink-0" />
                  ) : trace.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  )}
                  <Wrench className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono font-medium truncate">{trace.name}</span>
                </span>
                <span className="flex items-center gap-2 font-mono text-slate-500 shrink-0">
                  {trace.durationMs !== undefined && <span>{trace.durationMs}ms</span>}
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>
              {isOpen && (
                <div className="border-t border-slate-200 dark:border-slate-800 px-3 py-2.5 space-y-2 bg-slate-50 dark:bg-[#090D14] text-xs font-mono">
                  <pre className="overflow-x-auto text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                    {JSON.stringify(trace.args, null, 2)}
                  </pre>
                  {trace.result !== undefined && (
                    <pre className="overflow-x-auto max-h-52 text-slate-800 dark:text-slate-200 whitespace-pre-wrap border-t border-slate-200 dark:border-slate-800 pt-2">
                      {typeof trace.result === 'string'
                        ? trace.result
                        : JSON.stringify(trace.result, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="relative flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50 dark:bg-[#0B0F17]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          await handleFiles(e.dataTransfer.files);
        }
      }}
    >
      {isDragging && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-blue-600/15 backdrop-blur-xs border-2 border-dashed border-blue-500 m-3 rounded-2xl pointer-events-none">
          <div className="rounded-xl bg-white dark:bg-slate-900 px-6 py-4 text-sm font-semibold text-slate-900 dark:text-white shadow-lg">
            Drop images, videos, audio, PDF, or code files to attach
          </div>
        </div>
      )}

      {/* Top Chat Header (All Custom Top-Down Popovers — Zero Native OS Select) */}
      <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E131D] px-3 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {!sidebarOpen && (
            <button
              type="button"
              onClick={onOpenSidebar}
              title="Open sidebar"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          )}

          <CustomDropdown
            value={activeAgent.id}
            options={agentOptions}
            onChange={(val) => onUpdateThread((t) => ({ ...t, agentId: val }))}
            panelTitle="Select Agent"
            ariaLabel="Select Agent"
            searchable={false}
            footerAction={{
              label: '+ Create New Agent',
              onClick: onCreateAgent,
            }}
          />

          <CustomDropdown
            value={activeProvider?.id || ''}
            options={providerOptions}
            onChange={(val) => onUpdateThread((t) => ({ ...t, providerId: val }))}
            panelTitle="Switch AI Model / Provider"
            ariaLabel="Select Model Provider"
            footerAction={{
              label: 'Manage Providers & Keys...',
              onClick: () => onOpenSettingsPanel('providers'),
            }}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Quick Command Palette (Ctrl+K)"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Command className="w-3.5 h-3.5" />
            <span className="hidden lg:inline font-mono text-[11px] text-slate-400">
              Ctrl+K
            </span>
          </button>

          {thread.messages.length > 0 && (
            <button
              type="button"
              onClick={exportMarkdown}
              title="Export chat as Markdown"
              className="hidden md:inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGetCodeModal(true)}
            title="Get AI Studio SDK Code (TypeScript, Python, cURL)"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Get Code</span>
          </button>

          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            title="Side-by-side compare 2 models"
            className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              compareMode
                ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Compare</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAgentDrawer((v) => !v)}
            title="Agent Settings & Long-Chat Memory"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showAgentDrawer
                ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Toggle theme"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <PWAInstallButton compact />
        </div>
      </header>

      {/* Main Chat + Slide-Over Agent & Memory Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
            {thread.messages.length === 0 ? (
              <div className="max-w-3xl mx-auto pt-8 space-y-8">
                <div className="space-y-2">
                  <div className="inline-flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Bot className="w-4 h-4 text-blue-500" />
                    <span>{activeAgent.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeProvider?.model}</span>
                    <span aria-hidden="true">·</span>
                    <span>Thinking: {effectiveThinking}</span>
                    <span aria-hidden="true">·</span>
                    <span>Full-Chat Memory On</span>
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white">
                    What shall we build or research today?
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
                    Send text, images, videos, voice recordings, PDFs, or code files. Choose any thinking depth, switch providers mid-chat, and rely on automatic rolling memory across long conversations.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {QUICK_STARTERS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => runPrompt(item.prompt, [])}
                      className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 hover:border-blue-500/60 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {item.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6">
                {thread.messages.map((msg, msgIdx) => (
                  <div
                    key={msg.id}
                    className={
                      msg.role === 'user' ? 'flex justify-end group' : 'space-y-3 group'
                    }
                  >
                    {msg.role === 'user' ? (
                      <div className="max-w-[85%] space-y-2 items-end flex flex-col">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-2">
                            {msg.attachments.map((att) => {
                              const dataUri = `data:${att.mimeType};base64,${att.dataBase64}`;
                              if (att.kind === 'image') {
                                return (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({ src: dataUri, name: att.name })
                                    }
                                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 max-w-52 cursor-pointer"
                                  >
                                    <img
                                      src={dataUri}
                                      alt={att.name}
                                      className="max-h-44 object-cover"
                                    />
                                  </button>
                                );
                              }
                              if (att.kind === 'video') {
                                return (
                                  <video
                                    key={att.id}
                                    src={dataUri}
                                    controls
                                    className="rounded-xl border border-slate-200 dark:border-slate-700 max-w-64 max-h-48"
                                  />
                                );
                              }
                              if (att.kind === 'audio') {
                                return (
                                  <div
                                    key={att.id}
                                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2"
                                  >
                                    <audio
                                      src={dataUri}
                                      controls
                                      className="h-8 max-w-60"
                                    />
                                  </div>
                                );
                              }
                              return (
                                <div
                                  key={att.id}
                                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-700 dark:text-slate-200"
                                >
                                  <FileText className="w-3.5 h-3.5 text-blue-500" />
                                  <span className="truncate max-w-40">{att.name}</span>
                                  <span className="text-slate-400 font-mono">
                                    {formatBytes(att.size)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {editingMsgId === msg.id ? (
                          <div className="w-full min-w-[260px] sm:min-w-[380px] rounded-xl border border-blue-500 bg-white dark:bg-slate-900 p-3 space-y-2">
                            <textarea
                              rows={3}
                              value={editingContent}
                              onChange={(e) => setEditingContent(e.target.value)}
                              className="w-full resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-2.5 py-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEditedUserMessage(msgIdx, msg)}
                                className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                              >
                                Save & Resend
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {msg.content && (
                              <div className="rounded-2xl bg-blue-600 px-4 py-2.5 text-sm text-white leading-relaxed whitespace-pre-wrap">
                                {msg.content}
                              </div>
                            )}
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity text-[11px] text-slate-400">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(msg.id);
                                  setEditingContent(msg.content);
                                }}
                                title="Edit & resend"
                                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => pinTextToMemory(msg.content)}
                                title="Pin to chat memory"
                                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-blue-500 cursor-pointer"
                              >
                                <Pin className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteMessage(msg.id)}
                                title="Delete"
                                className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ) : msg.compareBranches ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {msg.compareBranches.map((branch) => (
                          <div
                            key={branch.providerId}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between text-xs border-b border-slate-200 dark:border-slate-800 pb-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {branch.providerName}
                              </span>
                              <span className="font-mono text-slate-500">
                                {branch.model}
                              </span>
                            </div>
                            {renderToolTraces(branch.toolTraces)}
                            {branch.content ? (
                              <div className="prose prose-sm dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 break-words">
                                <ReactMarkdown
                                  remarkPlugins={[remarkGfm]}
                                  components={{ code: CodeBlockRenderer }}
                                >
                                  {branch.content}
                                </ReactMarkdown>
                              </div>
                            ) : branch.isStreaming ? (
                              <div className="flex items-center gap-2 text-xs text-slate-500">
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                                Streaming...
                              </div>
                            ) : null}
                            {branch.error && (
                              <div className="text-xs text-red-500">{branch.error}</div>
                            )}
                            {branch.metrics && (
                              <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                                TTFT {branch.metrics.ttftMs}ms · Total{' '}
                                {branch.metrics.totalMs}ms · {branch.metrics.toolCount}{' '}
                                tools
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {renderToolTraces(msg.toolTraces)}

                        {msg.thought && (
                          <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                            <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300">
                              Reasoning Trace
                            </summary>
                            <p className="mt-2 whitespace-pre-wrap leading-relaxed">
                              {msg.thought}
                            </p>
                          </details>
                        )}

                        {msg.content ? (
                          <CodeStudioContext.Provider value={onOpenInAppStudio}>
                            <div className="prose prose-sm dark:prose-invert max-w-none text-slate-800 dark:text-slate-200 leading-relaxed break-words">
                              <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{ code: CodeBlockRenderer }}
                              >
                                {msg.content}
                              </ReactMarkdown>
                            </div>
                          </CodeStudioContext.Provider>
                        ) : !msg.error && !msg.stopped ? (
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                            <span>Thinking and streaming...</span>
                          </div>
                        ) : null}

                        {msg.stopped && (
                          <div className="text-xs text-amber-500">
                            Generation stopped by user.
                          </div>
                        )}

                        {msg.error && (
                          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-500">
                            {msg.error}
                          </div>
                        )}

                        {msg.citations && msg.citations.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
                            <span>Sources:</span>
                            {msg.citations
                              .filter((c) => /^https?:\/\//i.test(c.url))
                              .map((c) => {
                                let host = c.url;
                                try {
                                  host = new URL(c.url).hostname;
                                } catch {
                                  // keep raw
                                }
                                return (
                                  <a
                                    key={c.url}
                                    href={c.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <span>{c.title || host}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                );
                              })}
                          </div>
                        )}

                        {(msg.content || msg.metrics || msg.stopped || msg.error) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
                            <div className="flex items-center gap-1">
                              {msg.content && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => copyMessage(msg.id, msg.content)}
                                    className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    {copiedMsgId === msg.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => speakText(msg.id, msg.content)}
                                    className={`inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer ${
                                      speakingMsgId === msg.id ? 'text-blue-500' : ''
                                    }`}
                                  >
                                    <Volume2 className="w-3.5 h-3.5" />
                                    <span>
                                      {speakingMsgId === msg.id ? 'Stop' : 'Speak'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => pinTextToMemory(msg.content)}
                                    title="Pin key answer to chat memory"
                                    className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                                  >
                                    <Pin className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => regenerateMessage(msgIdx)}
                                className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Retry</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteMessage(msg.id)}
                                title="Delete response"
                                className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {msg.metrics && (
                              <div className="font-mono text-[11px] flex flex-wrap items-center gap-1.5">
                                <span>{msg.metrics.model}</span>
                                <span aria-hidden="true">·</span>
                                <span>TTFT {msg.metrics.ttftMs}ms</span>
                                <span aria-hidden="true">·</span>
                                <span>Total {msg.metrics.totalMs}ms</span>
                                <span aria-hidden="true">·</span>
                                <span>{msg.metrics.toolCount} tools</span>
                                {msg.metrics.memoryDigestActive && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-blue-500">Memory Digest</span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {/* Bottom Multimodal Composer + Top-Up Feature Strip */}
          <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E131D]">
            <div className="max-w-3xl mx-auto space-y-2.5 relative">
              {/* One-Tap Approval Gate Banner */}
              {pendingApproval && (
                <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>
                        Approval Required: <code className="font-mono">{pendingApproval.toolName}</code>
                      </span>
                    </div>
                  </div>
                  <pre className="rounded-lg bg-slate-950/90 text-slate-200 p-2 text-[11px] font-mono overflow-x-auto max-h-28">
                    {JSON.stringify(pendingApproval.args, null, 2)}
                  </pre>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={approvalNote}
                      onChange={(e) => setApprovalNote(e.target.value)}
                      placeholder="Optional steering note if declining..."
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => submitToolApproval(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve &amp; Run
                      </button>
                      <button
                        type="button"
                        onClick={() => submitToolApproval(false)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Slash Commands Popover */}
              {showSlashMenu && (
                <div className="absolute bottom-full left-0 mb-2 z-40 w-80 max-w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111622] shadow-xl p-1.5 space-y-0.5">
                  <div className="px-2.5 py-1 text-[11px] font-semibold text-slate-500">
                    Slash Prompt Templates
                  </div>
                  {SLASH_COMMANDS.map((cmd) => (
                    <button
                      key={cmd.command}
                      type="button"
                      onClick={() => {
                        setInput(cmd.template);
                        setShowSlashMenu(false);
                      }}
                      className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {cmd.command}
                        </span>
                        <span className="text-slate-700 dark:text-slate-200 font-medium">
                          {cmd.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {cmd.description}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Compare Model Picker Bar */}
              {compareMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-500/30 bg-blue-600/5 px-3 py-2 text-xs">
                  <span className="font-medium text-blue-600 dark:text-blue-400">
                    Compare Mode Active
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">Against:</span>
                    <CustomDropdown
                      value={compareProviderId}
                      options={providerOptions}
                      onChange={setCompareProviderId}
                      direction="up"
                      align="right"
                      panelTitle="Compare Provider"
                    />
                  </div>
                </div>
              )}

              {attachError && <div className="text-xs text-red-500 px-1">{attachError}</div>}

              {/* Staged Attachments Preview */}
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att) => {
                    const dataUri = `data:${att.mimeType};base64,${att.dataBase64}`;
                    return (
                      <div
                        key={att.id}
                        className="relative group flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-1.5 pr-7 text-xs"
                      >
                        {att.kind === 'image' ? (
                          <img
                            src={dataUri}
                            alt={att.name}
                            className="w-9 h-9 rounded object-cover"
                          />
                        ) : att.kind === 'video' ? (
                          <Film className="w-5 h-5 text-blue-500 ml-1" />
                        ) : att.kind === 'audio' ? (
                          <Mic className="w-5 h-5 text-emerald-500 ml-1" />
                        ) : (
                          <FileText className="w-5 h-5 text-slate-400 ml-1" />
                        )}
                        <div className="min-w-0 max-w-32">
                          <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                            {att.name}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {formatBytes(att.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                          }
                          className="absolute right-1.5 top-1.5 p-0.5 rounded text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Quick Feature Control Row above/integrated with composer */}
              <div className="flex flex-wrap items-center gap-1.5">
                <CustomDropdown
                  value={effectiveThinking}
                  options={THINKING_OPTIONS}
                  onChange={(val) =>
                    onUpdateThread((t) => ({
                      ...t,
                      thinkingLevel: val as ThinkingLevel,
                    }))
                  }
                  direction="up"
                  searchable={false}
                  panelTitle="Thinking Depth"
                  ariaLabel="Thinking level"
                />

                <CustomDropdown
                  value={String(effectiveTemperature)}
                  options={STYLE_OPTIONS}
                  onChange={(val) =>
                    onUpdateThread((t) => ({ ...t, temperature: Number(val) }))
                  }
                  direction="up"
                  searchable={false}
                  panelTitle="Response Style"
                  ariaLabel="Response style"
                />

                <button
                  type="button"
                  onClick={() =>
                    onUpdateThread((t) => ({
                      ...t,
                      webSearchEnabled: !webSearchEnabled,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    webSearchEnabled
                      ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                      : 'border-slate-200 dark:border-slate-700/90 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Search</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateThread((t) => ({
                      ...t,
                      urlContextEnabled: !urlContextEnabled,
                    }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    urlContextEnabled
                      ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                      : 'border-slate-200 dark:border-slate-700/90 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">URL Reader</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRequireApproval((v) => !v)}
                  title="Require one-tap approval before executing code, shell, or mutating HTTP/MCP actions"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    requireApproval
                      ? 'border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'border-slate-200 dark:border-slate-700/90 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Safe Gate</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenSettingsPanel('remote')}
                  title="Open Remote Mission Control & Workstation Bridge"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    remoteWorkstation.enabled
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-700/90 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {remoteWorkstation.enabled ? (
                    <Laptop className="w-3.5 h-3.5" />
                  ) : (
                    <Radio className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {remoteWorkstation.enabled ? remoteWorkstation.name || 'PC Bridge' : 'Remote'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateThread((t) => ({
                      ...t,
                      responseFormat: t.responseFormat === 'json' ? 'text' : 'json',
                    }))
                  }
                  title="Force strict JSON structured response"
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    thread.responseFormat === 'json'
                      ? 'border-blue-600 bg-blue-600/10 text-blue-600 dark:text-blue-400'
                      : 'border-slate-200 dark:border-slate-700/90 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Braces className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenSettingsPanel('studio')}
                  title="Open App Studio to build and live-play web apps & games"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/90 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <AppWindow className="w-3.5 h-3.5 text-blue-500" />
                  <span className="hidden sm:inline">App Studio</span>
                </button>
              </div>

              {/* Composer Input Box */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 focus-within:ring-2 focus-within:ring-blue-500">
                <textarea
                  value={input}
                  onChange={(e) => {
                    const val = e.target.value;
                    setInput(val);
                    setShowSlashMenu(val === '/');
                  }}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!isStreaming) runPrompt(input, attachments);
                    }
                  }}
                  rows={2}
                  placeholder="Message Agent Haru... (Type / for prompt templates, or drop images, video, audio, PDF, code)"
                  className="w-full resize-none bg-transparent px-1.5 py-1 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />

                <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*,audio/*,.pdf,.txt,.md,.json,.ts,.tsx,.js,.py,.csv,.html,.css"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          handleFiles(e.target.files);
                          e.target.value = '';
                        }
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach image, video, audio, PDF, or code"
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Media</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleRecording}
                      title={isRecording ? 'Stop audio note' : 'Attach voice recording'}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                        isRecording
                          ? 'bg-red-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">
                        {isRecording ? 'Stop Rec' : 'Audio'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleDictation}
                      title={isDictating ? 'Stop speech dictation' : 'Live voice-to-text dictation'}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                        isDictating
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <AudioLines className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">
                        {isDictating ? 'Listening' : 'Dictate'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setAutoSpeak((v) => !v)}
                      title="Auto-read AI replies aloud"
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer ${
                        autoSpeak
                          ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                          : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSlashMenu((s) => !s)}
                      title="Slash prompt templates"
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                        showSlashMenu
                          ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Slash className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Prompts</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onSaveAgent({ ...activeAgent, turboMode: !activeAgent.turboMode })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                        activeAgent.turboMode
                          ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
                          : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Turbo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenSettingsPanel('knowledge')}
                      title="Manage Knowledge Base RAG documents"
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="hidden md:inline font-mono text-[11px]">
                        KB:{knowledgeDocs.filter((d) => d.enabled).length}
                      </span>
                    </button>
                  </div>

                  {/* Send OR Stop Generation Button */}
                  <div className="flex items-center gap-2 shrink-0">
                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={stopGeneration}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => runPrompt(input, attachments)}
                        disabled={!input.trim() && attachments.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Slide-Over Agent Settings & Long-Chat Memory Drawer */}
        {showAgentDrawer && (
          <aside className="fixed sm:static inset-y-0 right-0 z-40 w-80 max-w-[90vw] shrink-0 border-l border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E131D] p-4 overflow-y-auto space-y-5 shadow-xl sm:shadow-none">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Agent & Memory
              </h2>
              <button
                type="button"
                onClick={() => setShowAgentDrawer(false)}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Long-Chat Memory Inspector */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Full-Chat Memory
                </span>
                <span className="font-mono text-[11px] text-emerald-500">
                  {thread.messages.length} turns active
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Every provider receives full conversation continuity with automatic rolling digest compression on long threads plus your pinned facts below.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newFactInput.trim()) return;
                  pinTextToMemory(newFactInput);
                  setNewFactInput('');
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={newFactInput}
                  onChange={(e) => setNewFactInput(e.target.value)}
                  placeholder="Pin a permanent fact..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>

              {(thread.pinnedFacts || []).length > 0 && (
                <div className="space-y-1 pt-1">
                  {(thread.pinnedFacts || []).map((fact, idx) => (
                    <div
                      key={`${fact}_${idx}`}
                      className="flex items-start justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-slate-700 dark:text-slate-300 break-words">
                        {fact}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateThread((t) => ({
                            ...t,
                            pinnedFacts: (t.pinnedFacts || []).filter(
                              (_, i) => i !== idx
                            ),
                          }))
                        }
                        className="text-slate-400 hover:text-red-500 shrink-0 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Persistent Cross-Chat KV Memory (Synced with AI workspace_memory tool) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Cross-Chat KV Memory
                </span>
                <span className="font-mono text-[11px] text-blue-500">
                  {Object.keys(kvMemory).length} keys
                </span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const k = kvKeyInput.trim();
                  if (!k) return;
                  onSaveKvMemory({ ...kvMemory, [k]: kvValInput.trim() });
                  setKvKeyInput('');
                  setKvValInput('');
                }}
                className="space-y-1.5"
              >
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={kvKeyInput}
                    onChange={(e) => setKvKeyInput(e.target.value)}
                    placeholder="Key (e.g. role)"
                    className="w-1/2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={kvValInput}
                    onChange={(e) => setKvValInput(e.target.value)}
                    placeholder="Value"
                    className="w-1/2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  + Save Permanent Key
                </button>
              </form>
              {Object.entries(kvMemory).length > 0 && (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {Object.entries(kvMemory).map(([k, v]) => (
                    <div
                      key={k}
                      className="flex items-start justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0 break-words">
                        <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {k}
                        </span>
                        <span className="text-slate-400"> = </span>
                        <span className="text-slate-700 dark:text-slate-300">{v}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...kvMemory };
                          delete next[k];
                          onSaveKvMemory(next);
                        }}
                        className="text-slate-400 hover:text-red-500 shrink-0 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Agent Name
                </label>
                <input
                  type="text"
                  value={activeAgent.name}
                  onChange={(e) =>
                    onSaveAgent({ ...activeAgent, name: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-500">
                    System Prompt
                  </label>
                  <CustomDropdown
                    value=""
                    placeholder="Load Preset"
                    options={SYSTEM_PROMPT_PRESETS.map((p) => ({
                      value: p.name,
                      label: p.name,
                    }))}
                    onChange={(name) => {
                      const found = SYSTEM_PROMPT_PRESETS.find((x) => x.name === name);
                      if (found) {
                        onSaveAgent({ ...activeAgent, systemInstruction: found.prompt });
                      }
                    }}
                    align="right"
                    searchable={false}
                    triggerClassName="py-1 px-2 text-[11px]"
                  />
                </div>
                <textarea
                  rows={4}
                  value={activeAgent.systemInstruction}
                  onChange={(e) =>
                    onSaveAgent({ ...activeAgent, systemInstruction: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 leading-relaxed"
                />
              </div>

              <label className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span className="flex items-center gap-1.5 font-medium">
                  <Cpu className="w-3.5 h-3.5 text-blue-500" />
                  Parallel Tool Execution
                </span>
                <input
                  type="checkbox"
                  checked={activeAgent.parallelTools}
                  onChange={(e) =>
                    onSaveAgent({ ...activeAgent, parallelTools: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
              </label>

              <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                <span>Max Reasoning Steps</span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={activeAgent.maxSteps}
                  onChange={(e) =>
                    onSaveAgent({
                      ...activeAgent,
                      maxSteps: Math.max(1, Math.min(12, Number(e.target.value) || 6)),
                    })
                  }
                  className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-mono text-right"
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Enabled Tools & Plugins
                </span>
                <button
                  type="button"
                  onClick={() => onOpenSettingsPanel('plugins')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Manage
                </button>
              </div>
              <div className="space-y-1">
                {plugins.map((pl) => {
                  const checked = activeAgent.enabledPluginIds.includes(pl.id);
                  return (
                    <label
                      key={pl.id}
                      className="flex items-center justify-between py-1 text-xs cursor-pointer"
                    >
                      <span className="font-mono text-slate-700 dark:text-slate-300 truncate">
                        {pl.name}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...activeAgent.enabledPluginIds, pl.id]
                            : activeAgent.enabledPluginIds.filter((id) => id !== pl.id);
                          onSaveAgent({ ...activeAgent, enabledPluginIds: next });
                        }}
                        className="rounded border-slate-300 text-blue-600"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  MCP & GitHub
                </span>
                <button
                  type="button"
                  onClick={() => onOpenSettingsPanel('github')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Configure
                </button>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5" />
                  {github.repo}
                </span>
                <span>{github.autoAttachTools ? 'On' : 'Off'}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Connected MCP Servers:{' '}
                {mcpServers.filter((s) => s.status === 'connected').length}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
        >
          <div
            className="max-w-4xl max-h-full space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs text-white">
              <span className="flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4" />
                {lightboxImage.name}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 rounded bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.name}
              className="max-h-[82vh] rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {/* AI Studio Get SDK Code Modal */}
      {showGetCodeModal && (() => {
        const samplePrompt =
          input.trim() ||
          [...thread.messages].reverse().find((m) => m.role === 'user')?.content ||
          'Hello! Explain how quantum tunneling works.';
        const modelName = activeProvider?.model || 'gemini-helium';
        const sysPrompt = activeAgent.systemInstruction.replace(/`/g, '\\`');

        const snippets: Record<'typescript' | 'python' | 'curl', string> = {
          typescript: `import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const interaction = await ai.interactions.create({
  model: ${JSON.stringify(modelName)},
  system_instruction: ${JSON.stringify(activeAgent.systemInstruction)},
  input: ${JSON.stringify(samplePrompt)},
  generation_config: {
    thinking_level: ${JSON.stringify(effectiveThinking)},${
      thread.responseFormat === 'json' ? "\n    response_mime_type: 'application/json'," : ''
    }
  },${webSearchEnabled ? "\n  tools: [{ type: 'google_search' }]," : ''}
  store: false,
});

console.log(interaction.outputs);`,
          python: `from google import genai

client = genai.Client()

response = client.models.generate_content(
    model=${JSON.stringify(modelName)},
    contents=${JSON.stringify(samplePrompt)},
    config={
        "system_instruction": ${JSON.stringify(activeAgent.systemInstruction)},
        "temperature": ${effectiveTemperature},${
          thread.responseFormat === 'json' ? '\n        "response_mime_type": "application/json",' : ''
        }
    },
)

print(response.text)`,
          curl: `curl -X POST "https://generativelanguage.googleapis.com/v1beta/interactions" \\
  -H "Content-Type: application/json" \\
  -H "x-goog-api-key: $GEMINI_API_KEY" \\
  -d '${JSON.stringify(
    {
      model: modelName,
      system_instruction: sysPrompt.slice(0, 180),
      input: samplePrompt,
      generation_config: { thinking_level: effectiveThinking },
    },
    null,
    2
  )}'`,
        };

        const codeValue = snippets[sdkLang];
        return (
          <div
            onClick={() => setShowGetCodeModal(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111622] shadow-2xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Get SDK Code
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Run your current prompt, model, and system instruction from code.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGetCodeModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-lg">
                  {(['typescript', 'python', 'curl'] as const).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setSdkLang(lang)}
                      className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                        sdkLang === lang
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {lang === 'curl' ? 'cURL' : lang}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(codeValue);
                    setCopiedSdk(true);
                    setTimeout(() => setCopiedSdk(false), 1500);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
                >
                  {copiedSdk ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSdk ? 'Copied' : 'Copy Code'}
                </button>
              </div>

              <pre className="p-5 bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto max-h-[55vh] leading-relaxed">
                <code>{codeValue}</code>
              </pre>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
