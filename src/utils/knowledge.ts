import { KnowledgeDoc } from '../types';

export function chunkTextForRag(text: string, chunkSize = 900, overlap = 150): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + chunkSize, clean.length);
    if (end < clean.length) {
      const lastNewline = clean.lastIndexOf('\n', end);
      const lastSpace = clean.lastIndexOf(' ', end);
      if (lastNewline > start + chunkSize * 0.5) {
        end = lastNewline;
      } else if (lastSpace > start + chunkSize * 0.6) {
        end = lastSpace;
      }
    }
    const piece = clean.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export async function fileToKnowledgeDoc(file: File): Promise<KnowledgeDoc> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error(`${file.name} exceeds the 4 MB Knowledge Base text limit.`);
  }
  const text = await file.text();
  const trimmed = text.slice(0, 300_000);
  const chunks = chunkTextForRag(trimmed);
  if (chunks.length === 0) {
    throw new Error(`${file.name} contains no readable text.`);
  }
  return {
    id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: file.name,
    mimeType: file.type || 'text/plain',
    size: file.size,
    content: trimmed,
    chunks,
    enabled: true,
    createdAt: new Date().toISOString(),
  };
}
