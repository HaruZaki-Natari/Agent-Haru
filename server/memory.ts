import { ChatAttachment } from '../src/types.js';

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ChatAttachment[];
}

export interface PreparedContext {
  messages: ConversationMessage[];
  memorySystemBlock: string;
  digestActive: boolean;
  contextMessagesUsed: number;
}

const MAX_RECENT_BINARY_TURNS = 4;
const MAX_VERBATIM_TURNS = 24;
const MAX_TOTAL_CHARS = 48000;

function summarizeTurnLine(msg: ConversationMessage, idx: number): string {
  const speaker = msg.role === 'user' ? 'User' : 'Assistant';
  const cleaned = msg.content.replace(/\s+/g, ' ').trim();
  const snippet = cleaned.length > 320 ? `${cleaned.slice(0, 320)}...` : cleaned;
  const attNote =
    msg.attachments && msg.attachments.length > 0
      ? ` [Attachments: ${msg.attachments.map((a) => `${a.name} (${a.kind})`).join(', ')}]`
      : '';
  return `- Turn ${idx + 1} (${speaker}): ${snippet || '(media only)'}${attNote}`;
}

export function prepareLongContextMessages(
  rawMessages: ConversationMessage[],
  pinnedFacts: string[] = [],
  kvMemory: Record<string, string> = {}
): PreparedContext {
  const total = rawMessages.length;

  // Strip heavy binary base64 blobs from older turns (> last 4 messages) to keep requests fast & within payload limits
  const sanitized = rawMessages.map((msg, i) => {
    const isRecent = i >= total - MAX_RECENT_BINARY_TURNS;
    if (isRecent || !msg.attachments || msg.attachments.length === 0) {
      return msg;
    }
    const attSummary = msg.attachments
      .map((a) =>
        a.textPreview
          ? `[Earlier file ${a.name}: ${a.textPreview.slice(0, 400)}]`
          : `[Earlier ${a.kind}: ${a.name} (${a.mimeType})]`
      )
      .join('\n');
    return {
      role: msg.role,
      content: [msg.content, attSummary].filter(Boolean).join('\n'),
    };
  });

  const totalChars = sanitized.reduce((sum, m) => sum + m.content.length, 0);
  let selected = sanitized;
  let digestActive = false;
  const memorySections: string[] = [];

  if (pinnedFacts.length > 0) {
    memorySections.push(
      `Pinned Conversation Memory (always remember and honor):\n${pinnedFacts.map((f) => `- ${f}`).join('\n')}`
    );
  }

  const kvEntries = Object.entries(kvMemory);
  if (kvEntries.length > 0) {
    memorySections.push(
      `Workspace Key-Value Memory:\n${kvEntries.map(([k, v]) => `- ${k}: ${v}`).join('\n')}`
    );
  }

  if (sanitized.length > MAX_VERBATIM_TURNS || totalChars > MAX_TOTAL_CHARS) {
    digestActive = true;
    // Keep the very first 2 turns (initial goal/context) + latest turns up to budget
    const headCount = Math.min(2, sanitized.length);
    const tailKeep: ConversationMessage[] = [];
    let tailChars = 0;

    for (let i = sanitized.length - 1; i >= headCount; i--) {
      const m = sanitized[i];
      if (tailKeep.length >= MAX_VERBATIM_TURNS - headCount || (tailChars + m.content.length > MAX_TOTAL_CHARS && tailKeep.length >= 6)) {
        break;
      }
      tailKeep.unshift(m);
      tailChars += m.content.length;
    }

    const middleStart = headCount;
    const middleEnd = sanitized.length - tailKeep.length;
    const middleSlice = sanitized.slice(middleStart, middleEnd);

    if (middleSlice.length > 0) {
      // Condense middle turns while capping digest size
      const digestLines: string[] = [];
      let digestChars = 0;
      for (let i = 0; i < middleSlice.length; i++) {
        const line = summarizeTurnLine(middleSlice[i], middleStart + i);
        if (digestChars + line.length > 14000) {
          digestLines.push(`... (${middleSlice.length - i} additional earlier turns condensed)`);
          break;
        }
        digestLines.push(line);
        digestChars += line.length;
      }
      memorySections.push(
        `Earlier Conversation Digest (turns ${middleStart + 1} to ${middleEnd} — preserved for full continuity):\n${digestLines.join('\n')}`
      );
    }

    selected = [...sanitized.slice(0, headCount), ...tailKeep];
  }

  return {
    messages: selected,
    memorySystemBlock: memorySections.join('\n\n'),
    digestActive,
    contextMessagesUsed: selected.length,
  };
}
