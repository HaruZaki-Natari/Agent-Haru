import { AppStudioFile } from '../types';

const CONSOLE_BRIDGE_SCRIPT = `<script>
(function(){
  if (window.__haruSandboxBridge) return;
  window.__haruSandboxBridge = true;
  function send(level, args) {
    try {
      var parts = [];
      for (var i = 0; i < args.length; i++) {
        var v = args[i];
        if (typeof v === 'string') parts.push(v);
        else {
          try { parts.push(JSON.stringify(v)); } catch (e) { parts.push(String(v)); }
        }
      }
      window.parent.postMessage({
        source: 'haru-app-sandbox',
        level: level,
        message: parts.join(' ').slice(0, 1000),
        timestamp: new Date().toLocaleTimeString()
      }, '*');
    } catch (e) {}
  }
  ['log', 'info', 'warn', 'error'].forEach(function(lvl) {
    var orig = console[lvl];
    console[lvl] = function() {
      send(lvl, arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function(ev) {
    send('error', [ev.message + (ev.lineno ? ' (line ' + ev.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', function(ev) {
    send('error', ['Unhandled Promise Rejection: ' + (ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason))]);
  });
})();
</script>`;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function compileAppProjectToSrcDoc(files: AppStudioFile[]): string {
  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  const cssFiles = files.filter((f) => f.path.toLowerCase().endsWith('.css'));
  const jsFiles = files.filter((f) => /\.(js|mjs)$/i.test(f.path));

  let html =
    htmlFile?.content ||
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Haru App Studio Preview</title>
</head>
<body>
  <div id="app"></div>
</body>
</html>`;

  for (const css of cssFiles) {
    const escapedPath = escapeRegExp(css.path.replace(/^\.?\//, ''));
    const linkPattern = new RegExp(
      `<link[^>]+href=["'](?:\\.?\\/)?${escapedPath}["'][^>]*>`,
      'gi'
    );
    html = html.replace(linkPattern, '');
  }

  for (const js of jsFiles) {
    const escapedPath = escapeRegExp(js.path.replace(/^\.?\//, ''));
    const scriptPattern = new RegExp(
      `<script[^>]+src=["'](?:\\.?\\/)?${escapedPath}["'][^>]*>\\s*<\\/script>`,
      'gi'
    );
    html = html.replace(scriptPattern, '');
  }

  const combinedCss = cssFiles.map((f) => `/* ${f.path} */\n${f.content}`).join('\n\n');
  const combinedJs = jsFiles
    .map((f) => `// ${f.path}\n${f.content}`)
    .join('\n\n');

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1>\n${CONSOLE_BRIDGE_SCRIPT}`);
  } else {
    html = `${CONSOLE_BRIDGE_SCRIPT}\n${html}`;
  }

  if (combinedCss.trim()) {
    const styleTag = `<style>\n${combinedCss}\n</style>`;
    if (/<\/head>/i.test(html)) {
      html = html.replace(/<\/head>/i, `${styleTag}\n</head>`);
    } else {
      html = `${styleTag}\n${html}`;
    }
  }

  if (combinedJs.trim()) {
    const safeJs = combinedJs.replace(/<\/script>/gi, '<\\/script>');
    const scriptTag = `<script>\n${safeJs}\n</script>`;
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${scriptTag}\n</body>`);
    } else {
      html = `${html}\n${scriptTag}`;
    }
  }

  return html;
}

export function inferLanguageFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.svg')) return 'svg';
  return 'text';
}

export function parseGeneratedAppFiles(
  aiText: string,
  existingFiles: AppStudioFile[]
): { files: AppStudioFile[]; summary: string } {
  const blockRegex = /```([a-zA-Z0-9_.:/-]*)(?:[ \t]+([^\n]*))?\n([\s\S]*?)```/g;
  const parsedMap = new Map<string, AppStudioFile>();

  for (const f of existingFiles) {
    parsedMap.set(f.path, f);
  }

  let matchedAnyNamed = false;
  const fallbackBlocks: Array<{ lang: string; content: string }> = [];

  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(aiText)) !== null) {
    const rawTag = (match[1] || '').trim();
    const meta = (match[2] || '').trim();
    const content = (match[3] || '').trim();
    if (!content) continue;

    let filePath = '';
    const fileAttrMatch =
      meta.match(/file=["']?([^"'\s]+)["']?/i) ||
      meta.match(/^([a-zA-Z0-9_.-]+\.[a-zA-Z0-9]+)$/);
    if (fileAttrMatch) {
      filePath = fileAttrMatch[1];
    } else if (rawTag.includes(':')) {
      filePath = rawTag.split(':').slice(1).join(':').trim();
    } else if (rawTag.includes('.')) {
      filePath = rawTag;
    }

    if (filePath) {
      filePath = filePath.replace(/^\.?\//, '');
      matchedAnyNamed = true;
      parsedMap.set(filePath, {
        path: filePath,
        language: inferLanguageFromPath(filePath),
        content,
      });
    } else {
      fallbackBlocks.push({
        lang: rawTag.toLowerCase(),
        content,
      });
    }
  }

  if (!matchedAnyNamed && fallbackBlocks.length > 0) {
    const htmlBlock = fallbackBlocks.find((b) => b.lang === 'html' || b.lang === 'htm');
    const cssBlock = fallbackBlocks.find((b) => b.lang === 'css');
    const jsBlock = fallbackBlocks.find(
      (b) => b.lang === 'js' || b.lang === 'javascript'
    );

    if (htmlBlock) {
      parsedMap.set('index.html', {
        path: 'index.html',
        language: 'html',
        content: htmlBlock.content,
      });
    }
    if (cssBlock) {
      parsedMap.set('styles.css', {
        path: 'styles.css',
        language: 'css',
        content: cssBlock.content,
      });
    }
    if (jsBlock) {
      parsedMap.set('app.js', {
        path: 'app.js',
        language: 'javascript',
        content: jsBlock.content,
      });
    }
  }

  const summary = aiText
    .replace(blockRegex, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 500);

  return {
    files: Array.from(parsedMap.values()),
    summary: summary || 'App files updated.',
  };
}
