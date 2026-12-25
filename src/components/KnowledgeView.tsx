import React, { useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { KnowledgeDoc } from '../types';
import { chunkTextForRag, fileToKnowledgeDoc } from '../utils/knowledge';
import { formatBytes } from '../utils/attachments';

interface KnowledgeViewProps {
  docs: KnowledgeDoc[];
  onSaveDocs: (docs: KnowledgeDoc[]) => void;
}

export const KnowledgeView: React.FC<KnowledgeViewProps> = ({ docs, onSaveDocs }) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(docs[0]?.id || null);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const added: KnowledgeDoc[] = [];
    for (const file of Array.from(files)) {
      try {
        added.push(await fileToKnowledgeDoc(file));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to parse document');
      }
    }
    if (added.length > 0) {
      const next = [...added, ...docs];
      onSaveDocs(next);
      setSelectedDocId(added[0].id);
    }
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanText = rawText.trim();
    if (!cleanText) {
      setError('Paste or enter knowledge content first.');
      return;
    }
    const chunks = chunkTextForRag(cleanText);
    const created: KnowledgeDoc = {
      id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || `Note ${docs.length + 1}`,
      mimeType: 'text/markdown',
      size: new Blob([cleanText]).size,
      content: cleanText,
      chunks,
      enabled: true,
      createdAt: new Date().toISOString(),
    };
    onSaveDocs([created, ...docs]);
    setSelectedDocId(created.id);
    setTitle('');
    setRawText('');
  };

  const toggleDoc = (id: string) => {
    onSaveDocs(docs.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d)));
  };

  const deleteDoc = (id: string) => {
    const next = docs.filter((d) => d.id !== id);
    onSaveDocs(next);
    if (selectedDocId === id) {
      setSelectedDocId(next[0]?.id || null);
    }
  };

  const selectedDoc = docs.find((d) => d.id === selectedDocId) || docs[0];
  const queryMatches = searchQuery.trim()
    ? docs
        .filter((d) => d.enabled)
        .flatMap((d) =>
          d.chunks
            .map((chunk, idx) => ({
              docTitle: d.title,
              idx,
              chunk,
              hit: chunk.toLowerCase().includes(searchQuery.toLowerCase()),
            }))
            .filter((x) => x.hit)
        )
        .slice(0, 6)
    : [];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-500" />
              Knowledge Base (RAG)
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Upload manuals, specs, CSVs, or codebase files once. Every enabled document is automatically searchable across all Agents via <code className="font-mono">knowledge_search</code>.
            </p>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.py,.html,.css,.yml,.yaml,.xml,.log"
              onChange={(e) => {
                handleUploadFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload Documents
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-500">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Add Knowledge Note + Document List */}
          <div className="space-y-4">
            <form
              onSubmit={handleAddNote}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Add Quick Knowledge Note
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Document title (e.g. API Auth Spec)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <textarea
                rows={4}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste docs, company rules, code snippets, or reference notes..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Index into Knowledge Base
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-3 space-y-2">
              <div className="flex items-center justify-between px-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Indexed Documents ({docs.length})</span>
                <span className="font-mono text-[11px] text-emerald-500">
                  {docs.filter((d) => d.enabled).length} active
                </span>
              </div>
              {docs.length === 0 ? (
                <p className="px-1 py-4 text-xs text-slate-500">
                  No documents indexed yet. Upload text/code/CSV files or paste notes above.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {docs.map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      className={`rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                        selectedDoc?.id === doc.id
                          ? 'border-blue-500 bg-blue-600/5'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {doc.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="checkbox"
                            checked={doc.enabled}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleDoc(doc.id)}
                            title="Enable for RAG retrieval"
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteDoc(doc.id);
                            }}
                            className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-1 text-[11px] font-mono text-slate-500">
                        {doc.chunks.length} chunks · {formatBytes(doc.size)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Live RAG Search Tester & Chunk Inspector */}
          <div className="lg:col-span-2 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Test RAG Retrieval
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Type a keyword to preview matching chunks..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              {searchQuery.trim() && (
                <div className="space-y-2 pt-1">
                  {queryMatches.length === 0 ? (
                    <div className="text-xs text-slate-500">No matching passages in active documents.</div>
                  ) : (
                    queryMatches.map((m, i) => (
                      <div
                        key={`${m.docTitle}_${m.idx}_${i}`}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 text-xs space-y-1"
                      >
                        <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                          {m.docTitle} · Chunk #{m.idx + 1}
                        </div>
                        <div className="text-slate-700 dark:text-slate-300 line-clamp-4 whitespace-pre-wrap">
                          {m.chunk}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {selectedDoc && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {selectedDoc.title} — Chunks ({selectedDoc.chunks.length})
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    {selectedDoc.enabled ? 'Active in Agent RAG' : 'Disabled'}
                  </span>
                </div>
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {selectedDoc.chunks.map((chunk, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090D14] p-3 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap"
                    >
                      <div className="text-[10px] text-slate-400 mb-1">Chunk {idx + 1}</div>
                      {chunk}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
