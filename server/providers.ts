import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  AgentRunRequest,
  ChatAttachment,
  CitationItem,
  ProviderConfig,
  ThinkingLevel,
} from '../src/types.js';
import { waitForToolApproval } from './approvals.js';
import { prepareLongContextMessages } from './memory.js';
import { assertSafeExternalUrl } from './security.js';
import {
  ToolRuntimeContext,
  UnifiedToolSpec,
  buildUnifiedToolList,
  executeUnifiedTool,
} from './tools.js';

export type SseEmitter = (event: string, data: unknown) => void;

interface NormalizedToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

function getGeminiClient(apiKey?: string) {
  const key = apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveGeminiThinkingLevel(
  model: string,
  requested?: ThinkingLevel,
  turboMode?: boolean
): ThinkingLevel | undefined {
  const effective: ThinkingLevel | undefined = requested ?? (turboMode ? 'minimal' : undefined);
  if (!effective) return undefined;
  if (model === 'gemini-3.5-flash-lite') {
    return 'minimal';
  }
  if (model === 'gemini-4-hydrogen' && effective === 'minimal') {
    return 'low';
  }
  return effective;
}

function safeParseArgs(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null ? parsed : { value: parsed };
    } catch {
      return { raw };
    }
  }
  return {};
}

function buildGeminiContentBlocks(text: string, attachments?: ChatAttachment[]) {
  const blocks: Array<Record<string, unknown>> = [];
  if (attachments && attachments.length > 0) {
    for (const att of attachments) {
      if (att.kind === 'image' && att.dataBase64) {
        blocks.push({ type: 'image', mime_type: att.mimeType, data: att.dataBase64 });
      } else if (att.kind === 'video' && att.dataBase64) {
        blocks.push({ type: 'video', mime_type: att.mimeType, data: att.dataBase64 });
      } else if (att.kind === 'audio' && att.dataBase64) {
        blocks.push({ type: 'audio', mime_type: att.mimeType, data: att.dataBase64 });
      } else if (att.textPreview) {
        blocks.push({
          type: 'text',
          text: `[Attached file: ${att.name} (${att.mimeType})]\n\`\`\`\n${att.textPreview.slice(0, 30000)}\n\`\`\``,
        });
      } else if (att.dataBase64) {
        blocks.push({ type: 'document', mime_type: att.mimeType || 'application/pdf', data: att.dataBase64 });
      }
    }
  }
  if (text.trim() || blocks.length === 0) {
    blocks.push({ type: 'text', text: text || ' ' });
  }
  return blocks;
}

function buildOpenAiMessageContent(text: string, attachments?: ChatAttachment[]) {
  if (!attachments || attachments.length === 0) {
    return text;
  }
  const parts: Array<Record<string, unknown>> = [];
  const textExtras: string[] = [];

  for (const att of attachments) {
    if (att.kind === 'image' && att.dataBase64) {
      parts.push({
        type: 'image_url',
        image_url: { url: `data:${att.mimeType};base64,${att.dataBase64}` },
      });
    } else if (att.textPreview) {
      textExtras.push(`[Attached file: ${att.name}]\n${att.textPreview.slice(0, 24000)}`);
    } else {
      textExtras.push(`[Attached ${att.kind}: ${att.name} (${att.mimeType})]`);
    }
  }

  const combinedText = [text, ...textExtras].filter(Boolean).join('\n\n');
  if (parts.length === 0) {
    return combinedText;
  }
  if (combinedText) {
    parts.unshift({ type: 'text', text: combinedText });
  }
  return parts;
}

function buildAnthropicMessageContent(text: string, attachments?: ChatAttachment[]) {
  if (!attachments || attachments.length === 0) {
    return text;
  }
  const blocks: Array<Record<string, unknown>> = [];
  const textExtras: string[] = [];

  for (const att of attachments) {
    if (att.kind === 'image' && att.dataBase64) {
      blocks.push({
        type: 'image',
        source: { type: 'base64', media_type: att.mimeType, data: att.dataBase64 },
      });
    } else if (att.textPreview) {
      textExtras.push(`[Attached file: ${att.name}]\n${att.textPreview.slice(0, 24000)}`);
    } else {
      textExtras.push(`[Attached ${att.kind}: ${att.name} (${att.mimeType})]`);
    }
  }

  const combinedText = [text, ...textExtras].filter(Boolean).join('\n\n');
  if (combinedText) {
    blocks.push({ type: 'text', text: combinedText });
  }
  return blocks.length > 0 ? blocks : text;
}

function requiresHumanApproval(toolName: string, args: Record<string, unknown>, toolSpecs: UnifiedToolSpec[]): boolean {
  if (toolName === 'remote_exec' || toolName === 'code_sandbox') return true;
  if (toolName === 'remote_files' && String(args.operation || '') === 'write') return true;
  if (toolName === 'http_request' && String(args.method || 'GET').toUpperCase() !== 'GET') return true;
  if (toolName === 'github_repo_inspect' && String(args.action || '') === 'create_issue') return true;
  const spec = toolSpecs.find((t) => t.name === toolName);
  if (spec?.source === 'webhook' || spec?.source === 'javascript' || spec?.source === 'mcp') return true;
  return false;
}

async function runToolCalls(
  calls: NormalizedToolCall[],
  toolSpecs: UnifiedToolSpec[],
  ctx: ToolRuntimeContext,
  parallel: boolean,
  emit: SseEmitter,
  abortSignal?: AbortSignal
): Promise<Array<{ call: NormalizedToolCall; result: unknown; ok: boolean; durationMs: number }>> {
  const runOne = async (call: NormalizedToolCall) => {
    if (abortSignal?.aborted) {
      throw new Error('Aborted');
    }

    if (
      ctx.requireApproval &&
      ctx.runId &&
      requiresHumanApproval(call.name, call.arguments, toolSpecs)
    ) {
      emit('approval_required', {
        runId: ctx.runId,
        callId: call.id,
        toolName: call.name,
        args: call.arguments,
      });
      const decision = await waitForToolApproval(
        ctx.runId,
        call.id,
        call.name,
        call.arguments,
        abortSignal
      );
      if (!decision.approved) {
        const rejectedObj = {
          rejected: true,
          reason: decision.note || 'Action declined by user.',
        };
        emit('tool_result', {
          id: call.id,
          name: call.name,
          result: rejectedObj,
          ok: false,
          durationMs: 0,
        });
        return { call, result: rejectedObj, ok: false, durationMs: 0 };
      }
    }

    const t0 = Date.now();
    emit('tool_start', { id: call.id, name: call.name, args: call.arguments });
    try {
      const result = await executeUnifiedTool(call.name, call.arguments, toolSpecs, ctx);
      const durationMs = Date.now() - t0;
      emit('tool_result', { id: call.id, name: call.name, result, ok: true, durationMs });
      return { call, result, ok: true, durationMs };
    } catch (err) {
      const durationMs = Date.now() - t0;
      const errorMsg = err instanceof Error ? err.message : String(err);
      const errObj = { error: errorMsg };
      emit('tool_result', { id: call.id, name: call.name, result: errObj, ok: false, durationMs });
      return { call, result: errObj, ok: false, durationMs };
    }
  };

  if (parallel && calls.length > 1 && !ctx.requireApproval) {
    return Promise.all(calls.map(runOne));
  }
  const out = [];
  for (const call of calls) {
    out.push(await runOne(call));
  }
  return out;
}

async function runGeminiAgent(
  req: AgentRunRequest,
  provider: ProviderConfig,
  toolSpecs: UnifiedToolSpec[],
  ctx: ToolRuntimeContext,
  systemInstruction: string,
  preparedMessages: AgentRunRequest['messages'],
  digestActive: boolean,
  emit: SseEmitter,
  abortSignal?: AbortSignal
) {
  const ai = getGeminiClient(provider.type === 'gemini_custom' ? provider.apiKey : undefined);
  const model = provider.model?.trim() || 'gemini-helium';
  const requestedThinking = req.chatOptions?.thinkingLevel ?? provider.thinkingLevel;
  const thinkingLevel = resolveGeminiThinkingLevel(model, requestedThinking, req.agent.turboMode);

  const tools: Array<Record<string, unknown>> = toolSpecs.map((spec) => ({
    type: 'function',
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
  }));

  if (req.chatOptions?.webSearchEnabled ?? provider.enableGoogleSearch) {
    tools.push({ type: 'google_search' });
  }
  if (req.chatOptions?.urlContextEnabled ?? provider.enableUrlContext) {
    tools.push({ type: 'url_context' });
  }

  const inputTurns: Array<Record<string, unknown>> = preparedMessages.map((m) => ({
    type: m.role === 'user' ? 'user_input' : 'model_output',
    content: buildGeminiContentBlocks(m.content, m.attachments),
  }));

  const maxSteps = Math.max(1, Math.min(req.agent.maxSteps || 6, 12));
  const startedAt = Date.now();
  let ttftMs = 0;
  let totalToolCount = 0;
  let stepsCount = 0;
  const citationsMap = new Map<string, CitationItem>();

  let currentInput: unknown = inputTurns;

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    if (abortSignal?.aborted) break;
    stepsCount++;
    const reqPayload: Record<string, unknown> = {
      model,
      input: currentInput,
      system_instruction: systemInstruction,
      store: false,
      stream: true,
    };

    if (tools.length > 0) {
      reqPayload.tools = tools;
    }
    const genConfig: Record<string, unknown> = {};
    if (thinkingLevel) genConfig.thinking_level = thinkingLevel;
    if (req.chatOptions?.responseFormat === 'json') {
      genConfig.response_mime_type = 'application/json';
    }
    const effectiveMaxTokens = req.chatOptions?.maxTokens ?? provider.maxTokens;
    if (effectiveMaxTokens) genConfig.max_output_tokens = effectiveMaxTokens;
    if (Object.keys(genConfig).length > 0) {
      reqPayload.generation_config = genConfig;
    }

    const stream = await (ai.interactions.create as (p: unknown) => Promise<AsyncIterable<Record<string, unknown>>>)(
      reqPayload
    );

    const pendingFunctionCalls: NormalizedToolCall[] = [];
    const collectedSteps: Array<Record<string, unknown>> = [];

    for await (const event of stream) {
      if (abortSignal?.aborted) break;
      const eventType = String(event.event_type || '');
      if (eventType === 'step.delta') {
        const delta = (event.delta as Record<string, unknown>) || {};
        if (delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
          if (!ttftMs) ttftMs = Date.now() - startedAt;
          emit('text', { text: delta.text });
        } else if (
          (delta.type === 'thought' || delta.type === 'thought_summary') &&
          typeof delta.text === 'string' &&
          delta.text.length > 0
        ) {
          emit('thought', { text: delta.text });
        }
      } else if (eventType === 'step.stop' && event.step && typeof event.step === 'object') {
        collectedSteps.push(event.step as Record<string, unknown>);
      } else if (eventType === 'interaction.completed' && event.interaction && typeof event.interaction === 'object') {
        const inter = event.interaction as Record<string, unknown>;
        if (Array.isArray(inter.steps)) {
          collectedSteps.length = 0;
          for (const st of inter.steps) {
            if (st && typeof st === 'object') {
              collectedSteps.push(st as Record<string, unknown>);
            }
          }
        }
      }
    }

    if (abortSignal?.aborted) break;

    for (const step of collectedSteps) {
      if (step.type === 'function_call') {
        pendingFunctionCalls.push({
          id: String(step.id || `call_${Date.now()}_${pendingFunctionCalls.length}`),
          name: String(step.name || ''),
          arguments: safeParseArgs(step.arguments),
        });
      } else if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content as Array<Record<string, unknown>>) {
          if (block.type === 'text' && Array.isArray(block.annotations)) {
            for (const ann of block.annotations as Array<Record<string, unknown>>) {
              if (ann.type === 'url_citation' && typeof ann.url === 'string' && !citationsMap.has(ann.url)) {
                citationsMap.set(ann.url, {
                  url: ann.url,
                  title: typeof ann.title === 'string' ? ann.title : undefined,
                });
              }
            }
          }
        }
      }
    }

    if (citationsMap.size > 0) {
      emit('citations', { citations: Array.from(citationsMap.values()) });
    }

    if (pendingFunctionCalls.length === 0) {
      break;
    }

    totalToolCount += pendingFunctionCalls.length;
    const executed = await runToolCalls(
      pendingFunctionCalls,
      toolSpecs,
      ctx,
      req.agent.parallelTools,
      emit,
      abortSignal
    );

    const resultSteps = executed.map((ex) => ({
      type: 'function_result',
      call_id: ex.call.id,
      name: ex.call.name,
      result: JSON.stringify(ex.result),
    }));

    if (Array.isArray(currentInput)) {
      currentInput = [...currentInput, ...collectedSteps, ...resultSteps];
    }
  }

  emit('metrics', {
    providerName: provider.name,
    model,
    ttftMs: ttftMs || Date.now() - startedAt,
    totalMs: Date.now() - startedAt,
    toolCount: totalToolCount,
    stepsCount,
    contextMessagesUsed: preparedMessages.length,
    memoryDigestActive: digestActive,
  });
}

async function runOpenAiCompatibleAgent(
  req: AgentRunRequest,
  provider: ProviderConfig,
  toolSpecs: UnifiedToolSpec[],
  ctx: ToolRuntimeContext,
  systemInstruction: string,
  preparedMessages: AgentRunRequest['messages'],
  digestActive: boolean,
  emit: SseEmitter,
  abortSignal?: AbortSignal
) {
  const rawBase = (provider.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = rawBase.endsWith('/chat/completions') ? rawBase : `${rawBase}/chat/completions`;
  const safeUrl = await assertSafeExternalUrl(endpoint);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };
  if (provider.apiKey?.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  const tools = toolSpecs.map((spec) => ({
    type: 'function',
    function: {
      name: spec.name,
      description: spec.description,
      parameters: spec.parameters,
    },
  }));

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemInstruction },
    ...preparedMessages.map((m) => ({
      role: m.role,
      content: buildOpenAiMessageContent(m.content, m.attachments),
    })),
  ];

  const maxSteps = Math.max(1, Math.min(req.agent.maxSteps || 6, 12));
  const startedAt = Date.now();
  let ttftMs = 0;
  let totalToolCount = 0;
  let stepsCount = 0;
  let promptTokens = 0;
  let outputTokens = 0;
  const effectiveTemp = req.chatOptions?.temperature ?? provider.temperature;

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    if (abortSignal?.aborted) break;
    stepsCount++;
    const body: Record<string, unknown> = {
      model: provider.model,
      messages,
      stream: true,
    };
    if (effectiveTemp !== undefined) body.temperature = effectiveTemp;
    const effectiveMaxTokens = req.chatOptions?.maxTokens ?? provider.maxTokens;
    if (effectiveMaxTokens) body.max_tokens = effectiveMaxTokens;
    if (req.chatOptions?.responseFormat === 'json') {
      body.response_format = { type: 'json_object' };
    }
    if (tools.length > 0) body.tools = tools;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), provider.timeoutMs || 45000);
    const onParentAbort = () => controller.abort();
    abortSignal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`Provider HTTP ${res.status}: ${errTxt.slice(0, 400) || res.statusText}`);
      }

      if (!res.body) {
        throw new Error('Provider returned an empty stream body.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assistantText = '';
      const toolCallAcc = new Map<number, { id: string; name: string; argsRaw: string }>();

      while (true) {
        if (abortSignal?.aborted) {
          await reader.cancel().catch(() => {});
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          try {
            const parsed = JSON.parse(payload) as Record<string, unknown>;
            if (parsed.usage && typeof parsed.usage === 'object') {
              const u = parsed.usage as Record<string, unknown>;
              if (typeof u.prompt_tokens === 'number') promptTokens = u.prompt_tokens;
              if (typeof u.completion_tokens === 'number') outputTokens = u.completion_tokens;
            }
            const choices = Array.isArray(parsed.choices) ? (parsed.choices as Array<Record<string, unknown>>) : [];
            const delta = (choices[0]?.delta as Record<string, unknown>) || {};
            if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
              emit('thought', { text: delta.reasoning_content });
            }
            if (typeof delta.content === 'string' && delta.content) {
              if (!ttftMs) ttftMs = Date.now() - startedAt;
              assistantText += delta.content;
              emit('text', { text: delta.content });
            }
            if (Array.isArray(delta.tool_calls)) {
              for (const tc of delta.tool_calls as Array<Record<string, unknown>>) {
                const idx = typeof tc.index === 'number' ? tc.index : 0;
                const existing = toolCallAcc.get(idx) || {
                  id: String(tc.id || `call_${idx}_${Date.now()}`),
                  name: '',
                  argsRaw: '',
                };
                if (typeof tc.id === 'string' && tc.id) existing.id = tc.id;
                const fn = (tc.function as Record<string, unknown>) || {};
                if (typeof fn.name === 'string') existing.name += fn.name;
                if (typeof fn.arguments === 'string') existing.argsRaw += fn.arguments;
                toolCallAcc.set(idx, existing);
              }
            }
          } catch {
            // skip malformed SSE chunk
          }
        }
      }

      if (abortSignal?.aborted) break;

      const calls = Array.from(toolCallAcc.values()).filter((c) => c.name);
      if (calls.length === 0) {
        break;
      }

      messages.push({
        role: 'assistant',
        content: assistantText || null,
        tool_calls: calls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: c.argsRaw || '{}' },
        })),
      });

      const normalizedCalls: NormalizedToolCall[] = calls.map((c) => ({
        id: c.id,
        name: c.name,
        arguments: safeParseArgs(c.argsRaw),
      }));

      totalToolCount += normalizedCalls.length;
      const executed = await runToolCalls(
        normalizedCalls,
        toolSpecs,
        ctx,
        req.agent.parallelTools,
        emit,
        abortSignal
      );

      for (const ex of executed) {
        messages.push({
          role: 'tool',
          tool_call_id: ex.call.id,
          content: JSON.stringify(ex.result),
        });
      }
    } finally {
      clearTimeout(timer);
      abortSignal?.removeEventListener('abort', onParentAbort);
    }
  }

  emit('metrics', {
    providerName: provider.name,
    model: provider.model,
    ttftMs: ttftMs || Date.now() - startedAt,
    totalMs: Date.now() - startedAt,
    toolCount: totalToolCount,
    stepsCount,
    promptTokens: promptTokens || undefined,
    outputTokens: outputTokens || undefined,
    contextMessagesUsed: preparedMessages.length,
    memoryDigestActive: digestActive,
  });
}

async function runAnthropicAgent(
  req: AgentRunRequest,
  provider: ProviderConfig,
  toolSpecs: UnifiedToolSpec[],
  ctx: ToolRuntimeContext,
  systemInstruction: string,
  preparedMessages: AgentRunRequest['messages'],
  digestActive: boolean,
  emit: SseEmitter,
  abortSignal?: AbortSignal
) {
  const rawBase = (provider.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
  const endpoint = rawBase.endsWith('/messages') ? rawBase : `${rawBase}/messages`;
  const safeUrl = await assertSafeExternalUrl(endpoint);

  if (!provider.apiKey?.trim()) {
    throw new Error('Anthropic API key is required.');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': provider.apiKey.trim(),
    'anthropic-version': '2023-06-01',
    ...(provider.customHeaders || {}),
  };

  const tools = toolSpecs.map((spec) => ({
    name: spec.name,
    description: spec.description,
    input_schema: spec.parameters,
  }));

  const messages: Array<Record<string, unknown>> = preparedMessages.map((m) => ({
    role: m.role,
    content: buildAnthropicMessageContent(m.content, m.attachments),
  }));

  const maxSteps = Math.max(1, Math.min(req.agent.maxSteps || 6, 12));
  const startedAt = Date.now();
  let ttftMs = 0;
  let totalToolCount = 0;
  let stepsCount = 0;

  for (let stepIdx = 0; stepIdx < maxSteps; stepIdx++) {
    if (abortSignal?.aborted) break;
    stepsCount++;
    const body: Record<string, unknown> = {
      model: provider.model,
      max_tokens: provider.maxTokens || 4096,
      system: systemInstruction,
      messages,
      stream: true,
    };
    if (tools.length > 0) body.tools = tools;

    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    abortSignal?.addEventListener('abort', onParentAbort, { once: true });

    try {
      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const errTxt = await res.text().catch(() => '');
        throw new Error(`Anthropic HTTP ${res.status}: ${errTxt.slice(0, 400) || res.statusText}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const contentBlocks: Array<Record<string, unknown>> = [];
      const toolAcc = new Map<number, { id: string; name: string; jsonRaw: string }>();

      while (true) {
        if (abortSignal?.aborted) {
          await reader.cancel().catch(() => {});
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload) continue;
          try {
            const ev = JSON.parse(payload) as Record<string, unknown>;
            if (ev.type === 'content_block_start') {
              const idx = Number(ev.index ?? 0);
              const block = (ev.content_block as Record<string, unknown>) || {};
              if (block.type === 'tool_use') {
                toolAcc.set(idx, {
                  id: String(block.id || `toolu_${idx}`),
                  name: String(block.name || ''),
                  jsonRaw: '',
                });
              }
            } else if (ev.type === 'content_block_delta') {
              const idx = Number(ev.index ?? 0);
              const delta = (ev.delta as Record<string, unknown>) || {};
              if (delta.type === 'text_delta' && typeof delta.text === 'string') {
                if (!ttftMs) ttftMs = Date.now() - startedAt;
                emit('text', { text: delta.text });
              } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
                emit('thought', { text: delta.thinking });
              } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
                const entry = toolAcc.get(idx);
                if (entry) entry.jsonRaw += delta.partial_json;
              }
            }
          } catch {
            // ignore
          }
        }
      }

      if (abortSignal?.aborted) break;

      const toolCalls = Array.from(toolAcc.values()).filter((t) => t.name);
      if (toolCalls.length === 0) break;

      for (const tc of toolCalls) {
        contentBlocks.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: safeParseArgs(tc.jsonRaw),
        });
      }
      messages.push({ role: 'assistant', content: contentBlocks });

      const normalizedCalls: NormalizedToolCall[] = toolCalls.map((c) => ({
        id: c.id,
        name: c.name,
        arguments: safeParseArgs(c.jsonRaw),
      }));
      totalToolCount += normalizedCalls.length;
      const executed = await runToolCalls(
        normalizedCalls,
        toolSpecs,
        ctx,
        req.agent.parallelTools,
        emit,
        abortSignal
      );
      messages.push({
        role: 'user',
        content: executed.map((ex) => ({
          type: 'tool_result',
          tool_use_id: ex.call.id,
          content: JSON.stringify(ex.result),
        })),
      });
    } finally {
      abortSignal?.removeEventListener('abort', onParentAbort);
    }
  }

  emit('metrics', {
    providerName: provider.name,
    model: provider.model,
    ttftMs: ttftMs || Date.now() - startedAt,
    totalMs: Date.now() - startedAt,
    toolCount: totalToolCount,
    stepsCount,
    contextMessagesUsed: preparedMessages.length,
    memoryDigestActive: digestActive,
  });
}

async function runCustomHttpAgent(
  req: AgentRunRequest,
  provider: ProviderConfig,
  systemInstruction: string,
  preparedMessages: AgentRunRequest['messages'],
  digestActive: boolean,
  emit: SseEmitter,
  abortSignal?: AbortSignal
) {
  const safeUrl = await assertSafeExternalUrl(provider.baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(provider.customHeaders || {}),
  };
  if (provider.apiKey?.trim()) {
    headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;
  }

  const startedAt = Date.now();
  const res = await fetch(safeUrl.toString(), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: provider.model,
      system: systemInstruction,
      messages: preparedMessages,
    }),
    signal: abortSignal,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Custom Provider HTTP ${res.status}: ${text.slice(0, 300)}`);
  }

  let output = text;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    output =
      String(
        parsed.output_text ??
          parsed.response ??
          parsed.text ??
          parsed.content ??
          (Array.isArray(parsed.choices)
            ? ((parsed.choices[0] as Record<string, unknown>)?.message as Record<string, unknown>)?.content
            : '') ??
          text
      );
  } catch {
    // raw text
  }

  const nowMs = Date.now() - startedAt;
  emit('text', { text: output });
  emit('metrics', {
    providerName: provider.name,
    model: provider.model || 'custom',
    ttftMs: nowMs,
    totalMs: nowMs,
    toolCount: 0,
    stepsCount: 1,
    contextMessagesUsed: preparedMessages.length,
    memoryDigestActive: digestActive,
  });
}

export async function executeAgentStream(
  req: AgentRunRequest,
  emit: SseEmitter,
  abortSignal?: AbortSignal
) {
  const runId = crypto.randomUUID();
  const toolSpecs = buildUnifiedToolList(
    req.plugins,
    req.mcpServers,
    req.agent.enabledPluginIds,
    req.agent.enabledMcpIds,
    req.github,
    req.remoteWorkstation
  );

  const ctx: ToolRuntimeContext = {
    runId,
    requireApproval: Boolean(req.chatOptions?.requireApproval),
    github: req.github,
    remoteWorkstation: req.remoteWorkstation,
    kvMemory: { ...(req.kvMemory || {}) },
    knowledgeDocs: req.knowledgeDocs || [],
    onMemoryChange: (updatedMemory) => {
      emit('memory_update', { memory: updatedMemory });
    },
  };

  const prepared = prepareLongContextMessages(
    req.messages,
    req.chatOptions?.pinnedFacts || [],
    req.kvMemory || {}
  );

  const baseInstruction =
    req.agent.systemInstruction ||
    'You are Agent Haru, a fast and precise AI assistant.';
  const kbHint =
    req.knowledgeDocs && req.knowledgeDocs.length > 0
      ? `\n\n[Active Knowledge Base: ${req.knowledgeDocs.length} document(s) loaded (${req.knowledgeDocs.map((d) => d.title).join(', ')}). Use knowledge_search whenever relevant.]`
      : '';
  const remoteHint =
    req.remoteWorkstation?.enabled && req.remoteWorkstation.bridgeUrl?.trim()
      ? `\n\n[Remote Workstation Connected: ${req.remoteWorkstation.name}. You can inspect/edit files via remote_files or run terminal commands via remote_exec.]`
      : '';
  const jsonHint =
    req.chatOptions?.responseFormat === 'json'
      ? '\n\n[Structured JSON Mode Active: Respond ONLY with valid, strictly formatted JSON matching the user request. No markdown fences or commentary.]'
      : '';
  const fullSystemInstruction = prepared.memorySystemBlock
    ? `${baseInstruction}${kbHint}${remoteHint}${jsonHint}\n\n${prepared.memorySystemBlock}`
    : `${baseInstruction}${kbHint}${remoteHint}${jsonHint}`;

  let emittedAnyText = false;
  const wrappedEmit: SseEmitter = (event, data) => {
    if (event === 'text') emittedAnyText = true;
    emit(event, data);
  };

  const runWithProvider = async (provider: ProviderConfig) => {
    wrappedEmit('meta', {
      runId,
      providerName: provider.name,
      model: provider.model,
      toolsAvailable: toolSpecs.length,
      memoryDigestActive: prepared.digestActive,
    });

    switch (provider.type) {
      case 'gemini_builtin':
      case 'gemini_custom':
        await runGeminiAgent(
          req,
          provider,
          toolSpecs,
          ctx,
          fullSystemInstruction,
          prepared.messages,
          prepared.digestActive,
          wrappedEmit,
          abortSignal
        );
        break;
      case 'openai_compatible':
        await runOpenAiCompatibleAgent(
          req,
          provider,
          toolSpecs,
          ctx,
          fullSystemInstruction,
          prepared.messages,
          prepared.digestActive,
          wrappedEmit,
          abortSignal
        );
        break;
      case 'anthropic':
        await runAnthropicAgent(
          req,
          provider,
          toolSpecs,
          ctx,
          fullSystemInstruction,
          prepared.messages,
          prepared.digestActive,
          wrappedEmit,
          abortSignal
        );
        break;
      case 'custom_http':
        await runCustomHttpAgent(
          req,
          provider,
          fullSystemInstruction,
          prepared.messages,
          prepared.digestActive,
          wrappedEmit,
          abortSignal
        );
        break;
      default:
        throw new Error(`Unsupported provider type: ${String(provider.type)}`);
    }
  };

  try {
    await runWithProvider(req.provider);
  } catch (primaryErr) {
    if (abortSignal?.aborted) return;
    if (!emittedAnyText && req.fallbackProvider) {
      emit('thought', {
        text: `Primary provider (${req.provider.name}) failed (${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}). Failing over to ${req.fallbackProvider.name}...`,
      });
      await runWithProvider(req.fallbackProvider);
    } else {
      throw primaryErr;
    }
  }
}

export async function benchmarkProvider(provider: ProviderConfig): Promise<{
  ok: boolean;
  ttftMs: number;
  totalMs: number;
  testedAt: string;
  error?: string;
}> {
  const startedAt = Date.now();
  let ttftMs = 0;

  try {
    if (provider.type === 'gemini_builtin' || provider.type === 'gemini_custom') {
      const ai = getGeminiClient(provider.type === 'gemini_custom' ? provider.apiKey : undefined);
      const model = provider.model?.trim() || 'gemini-helium';
      const stream = await ai.interactions.create({
        model,
        input: 'Reply with OK.',
        store: false,
        stream: true,
        ...(model === 'gemini-helium' ? { generation_config: { thinking_level: 'minimal' as const } } : {}),
      });
      for await (const ev of stream) {
        if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && !ttftMs) {
          ttftMs = Date.now() - startedAt;
        }
      }
      const totalMs = Date.now() - startedAt;
      return { ok: true, ttftMs: ttftMs || totalMs, totalMs, testedAt: new Date().toISOString() };
    }

    if (provider.type === 'openai_compatible') {
      const rawBase = (provider.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const endpoint = rawBase.endsWith('/chat/completions') ? rawBase : `${rawBase}/chat/completions`;
      const safeUrl = await assertSafeExternalUrl(endpoint);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(provider.customHeaders || {}),
      };
      if (provider.apiKey?.trim()) headers['Authorization'] = `Bearer ${provider.apiKey.trim()}`;

      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
          max_tokens: 8,
          stream: true,
        }),
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => res.statusText);
        throw new Error(`HTTP ${res.status}: ${msg.slice(0, 200)}`);
      }
      if (res.body) {
        const reader = res.body.getReader();
        while (true) {
          const { done } = await reader.read();
          if (!ttftMs) ttftMs = Date.now() - startedAt;
          if (done) break;
        }
      }
      const totalMs = Date.now() - startedAt;
      return { ok: true, ttftMs: ttftMs || totalMs, totalMs, testedAt: new Date().toISOString() };
    }

    if (provider.type === 'anthropic') {
      const rawBase = (provider.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
      const endpoint = rawBase.endsWith('/messages') ? rawBase : `${rawBase}/messages`;
      const safeUrl = await assertSafeExternalUrl(endpoint);
      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': provider.apiKey?.trim() || '',
          'anthropic-version': '2023-06-01',
          ...(provider.customHeaders || {}),
        },
        body: JSON.stringify({
          model: provider.model,
          max_tokens: 8,
          messages: [{ role: 'user', content: 'Reply with OK.' }],
        }),
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => res.statusText);
        throw new Error(`HTTP ${res.status}: ${msg.slice(0, 200)}`);
      }
      const totalMs = Date.now() - startedAt;
      return { ok: true, ttftMs: totalMs, totalMs, testedAt: new Date().toISOString() };
    }

    const safeUrl = await assertSafeExternalUrl(provider.baseUrl);
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(provider.apiKey?.trim() ? { Authorization: `Bearer ${provider.apiKey.trim()}` } : {}),
        ...(provider.customHeaders || {}),
      },
      body: JSON.stringify({ model: provider.model, messages: [{ role: 'user', content: 'ping' }] }),
    });
    const totalMs = Date.now() - startedAt;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, ttftMs: totalMs, totalMs, testedAt: new Date().toISOString() };
  } catch (err) {
    return {
      ok: false,
      ttftMs: 0,
      totalMs: Date.now() - startedAt,
      testedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
