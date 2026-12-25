import { ChatAttachment } from '../types';

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'csv', 'tsv', 'xml', 'yaml', 'yml',
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java',
  'kt', 'swift', 'c', 'cpp', 'h', 'css', 'scss', 'html', 'sql', 'sh', 'env',
]);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readAsBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function fileToChatAttachment(file: File): Promise<ChatAttachment> {
  const maxBytes = 25 * 1024 * 1024; // 25 MB limit per file
  if (file.size > maxBytes) {
    throw new Error(`File "${file.name}" exceeds 25 MB limit.`);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const mime = file.type || (ext === 'pdf' ? 'application/pdf' : 'text/plain');

  let kind: ChatAttachment['kind'] = 'document';
  if (mime.startsWith('image/')) kind = 'image';
  else if (mime.startsWith('video/')) kind = 'video';
  else if (mime.startsWith('audio/')) kind = 'audio';

  const isTextLike =
    kind === 'document' &&
    (mime.startsWith('text/') ||
      mime.includes('json') ||
      mime.includes('javascript') ||
      mime.includes('xml') ||
      TEXT_EXTENSIONS.has(ext));

  let textPreview: string | undefined;
  if (isTextLike && file.size <= 512 * 1024) {
    textPreview = await file.text();
  }

  const dataBase64 = await readAsBase64(file);

  return {
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    kind,
    mimeType: mime,
    size: file.size,
    dataBase64,
    textPreview,
  };
}
