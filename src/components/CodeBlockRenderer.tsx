import React, { useState } from 'react';
import { Check, Copy, Eye, Play, Terminal } from 'lucide-react';

interface CodeBlockRendererProps {
  className?: string;
  children?: React.ReactNode;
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
  const [sandboxOut, setSandboxOut] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  if (isInline) {
    return (
      <code className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 text-[12px] font-mono text-slate-900 dark:text-slate-100">
        {children}
      </code>
    );
  }

  const isPreviewable = lang === 'html' || lang === 'svg';
  const isRunnableJs = lang === 'js' || lang === 'javascript';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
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
    <div className="my-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-800 bg-slate-900/90 text-xs text-slate-400">
        <span className="font-mono">{lang || 'code'}</span>
        <div className="flex items-center gap-2">
          {isPreviewable && (
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-blue-400 hover:bg-slate-800 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              {showPreview ? 'Code' : 'Preview'}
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
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {showPreview && isPreviewable ? (
        <div className="bg-white">
          <iframe
            title="Artifact Preview"
            sandbox="allow-scripts"
            srcDoc={
              lang === 'svg'
                ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;">${codeText}</body></html>`
                : codeText
            }
            className="w-full h-72 border-0"
          />
        </div>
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
          <pre className="whitespace-pre-wrap overflow-x-auto max-h-48">{sandboxOut}</pre>
        </div>
      )}
    </div>
  );
};
