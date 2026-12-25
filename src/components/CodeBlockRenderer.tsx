import React, { createContext, useContext, useMemo, useState } from 'react';
import {
  AppWindow,
  Check,
  Copy,
  Download,
  Eye,
  Maximize2,
  Play,
  Table,
  Terminal,
  X,
} from 'lucide-react';

export const CodeStudioContext = createContext<
  ((code: string, lang: string) => void) | null
>(null);

interface CodeBlockRendererProps {
  className?: string;
  children?: React.ReactNode;
}

function parseCsvRows(raw: string): string[][] | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const rows = lines.slice(0, 60).map((line) =>
    line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))
  );
  if (rows[0].length < 2) return null;
  return rows;
}

export const CodeBlockRenderer: React.FC<CodeBlockRendererProps> = ({
  className,
  children,
}) => {
  const match = /language-([a-zA-Z0-9_-]+)/.exec(className || '');
  const lang = match?.[1]?.toLowerCase() || '';
  const codeText = String(children ?? '').replace(/\n$/, '');
  const isInline = !className && !codeText.includes('\n');

  const [copied, setCopied] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showCanvasModal, setShowCanvasModal] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [sandboxOut, setSandboxOut] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const openInStudio = useContext(CodeStudioContext);

  const csvRows = useMemo(
    () => (lang === 'csv' ? parseCsvRows(codeText) : null),
    [lang, codeText]
  );

  if (isInline) {
    return (
      <code className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 text-[12px] font-mono text-slate-900 dark:text-slate-100">
        {children}
      </code>
    );
  }

  const isPreviewable = lang === 'html' || lang === 'svg';
  const isRunnableJs = lang === 'js' || lang === 'javascript';

  const artifactSrcDoc =
    lang === 'svg'
      ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#ffffff;">${codeText}</body></html>`
      : codeText;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownloadArtifact = () => {
    const ext = lang || 'txt';
    const blob = new Blob([isPreviewable && lang === 'svg' ? codeText : artifactSrcDoc], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `artifact-${Date.now()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunJs = async () => {
    setRunning(true);
    setSandboxOut(null);
    try {
      const res = await fetch('/api/tools/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plugin: {
            id: 'inline-sandbox',
            name: 'code_sandbox',
            description: 'Run JS',
            category: 'Compute',
            enabled: true,
            mode: 'builtin',
            parameters: { type: 'object', properties: {} },
          },
          args: { code: codeText },
        }),
      });
      const data = await res.json();
      setSandboxOut(
        data.ok
          ? JSON.stringify(data.output, null, 2)
          : `Error: ${data.error || 'Execution failed'}`
      );
    } catch (err) {
      setSandboxOut(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <div className="my-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 bg-slate-900/90 text-xs text-slate-400 gap-2">
          <span className="font-mono">{lang || 'code'}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {isPreviewable && (
              <>
                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-400 hover:bg-slate-800 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {showPreview ? 'Code' : 'Preview'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCanvasModal(true)}
                  title="Open Artifact Canvas fullscreen"
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-sky-400 hover:bg-slate-800 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Canvas</span>
                </button>
                {openInStudio && (
                  <button
                    type="button"
                    onClick={() => openInStudio(codeText, lang || 'html')}
                    title="Open & iterate in App Studio"
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-400 hover:bg-slate-800 cursor-pointer"
                  >
                    <AppWindow className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">App Studio</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadArtifact}
                  title="Download artifact file"
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {csvRows && (
              <button
                type="button"
                onClick={() => setShowTable((t) => !t)}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-400 hover:bg-slate-800 cursor-pointer"
              >
                <Table className="w-3.5 h-3.5" />
                {showTable ? 'Raw' : 'Table'}
              </button>
            )}
            {isRunnableJs && (
              <button
                type="button"
                onClick={handleRunJs}
                disabled={running}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-emerald-400 hover:bg-slate-800 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {running ? 'Running...' : 'Run'}
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        {showPreview && isPreviewable ? (
          <div className="bg-white">
            <iframe
              title="Artifact Preview"
              sandbox="allow-scripts"
              srcDoc={artifactSrcDoc}
              className="w-full h-80 border-0"
            />
          </div>
        ) : showTable && csvRows ? (
          <div className="overflow-x-auto bg-slate-900 p-2">
            <table className="w-full text-left text-xs text-slate-200 border-collapse">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  {csvRows[0].map((h, i) => (
                    <th key={i} className="px-2.5 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {csvRows.slice(1).map((row, rIdx) => (
                  <tr key={rIdx} className="border-b border-slate-800/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 font-mono">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : lang === 'diff' || lang === 'patch' ? (
          <pre className="p-3.5 overflow-x-auto text-xs font-mono leading-relaxed">
            {codeText.split('\n').map((line, idx) => {
              const cls = line.startsWith('+++') || line.startsWith('---')
                ? 'text-slate-400 font-semibold'
                : line.startsWith('+')
                  ? 'bg-emerald-500/15 text-emerald-300 block px-1'
                  : line.startsWith('-')
                    ? 'bg-red-500/15 text-red-300 block px-1'
                    : line.startsWith('@@')
                      ? 'text-sky-400 block'
                      : 'text-slate-200 block';
              return (
                <span key={idx} className={cls}>
                  {line}
                </span>
              );
            })}
          </pre>
        ) : (
          <pre className="p-3.5 overflow-x-auto text-xs font-mono text-slate-100 leading-relaxed">
            <code>{codeText}</code>
          </pre>
        )}

        {sandboxOut !== null && (
          <div className="border-t border-slate-800 bg-black/50 px-3.5 py-2.5 text-xs font-mono text-emerald-300">
            <div className="flex items-center gap-1.5 text-slate-400 mb-1">
              <Terminal className="w-3.5 h-3.5" />
              <span>Sandbox Output</span>
            </div>
            <pre className="whitespace-pre-wrap overflow-x-auto max-h-48">
              {sandboxOut}
            </pre>
          </div>
        )}
      </div>

      {/* Fullscreen Interactive Artifact Canvas Modal */}
      {showCanvasModal && isPreviewable && (
        <div
          onClick={() => setShowCanvasModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl h-[86vh] rounded-2xl border border-slate-700 bg-slate-950 flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="h-12 px-4 border-b border-slate-800 flex items-center justify-between text-xs text-slate-200">
              <span className="font-semibold font-mono">
                Interactive Artifact Canvas ({lang.toUpperCase()})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadArtifact}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setShowCanvasModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              title="Fullscreen Artifact Canvas"
              sandbox="allow-scripts"
              srcDoc={artifactSrcDoc}
              className="flex-1 w-full bg-white border-0"
            />
          </div>
        </div>
      )}
    </>
  );
};
