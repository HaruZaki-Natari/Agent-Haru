import React, { useState } from 'react';
import JSZip from 'jszip';
import {
  CheckCircle2,
  Download,
  FileArchive,
  PackageCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
import { AgentProfile, McpServerConfig, PluginDefinition, ProviderConfig } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface ReleaseViewProps {
  agents: AgentProfile[];
  providers: ProviderConfig[];
  plugins: PluginDefinition[];
  mcpServers: McpServerConfig[];
  onImportBundle: (data: {
    agents?: AgentProfile[];
    providers?: ProviderConfig[];
    plugins?: PluginDefinition[];
    mcpServers?: McpServerConfig[];
  }) => void;
}

export const ReleaseView: React.FC<ReleaseViewProps> = ({
  agents,
  providers,
  plugins,
  mcpServers,
  onImportBundle,
}) => {
  const [appId, setAppId] = useState('com.haruzaki.agentharu');
  const [appName, setAppName] = useState('Agent Haru');
  const [versionName, setVersionName] = useState('0.1.0');
  const [includeKeysInBackup, setIncludeKeysInBackup] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const liveOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://localhost:3000';

  const downloadAndroidApkProject = async () => {
    const zip = new JSZip();

    zip.file(
      'package.json',
      JSON.stringify(
        {
          name: 'agent-haru-android',
          version: versionName,
          private: true,
          scripts: {
            'cap:sync': 'npx cap sync android',
            'android:apk': 'cd android && ./gradlew assembleRelease',
          },
          dependencies: {
            '@capacitor/android': '^7.0.0',
            '@capacitor/core': '^7.0.0',
          },
          devDependencies: {
            '@capacitor/cli': '^7.0.0',
          },
        },
        null,
        2
      )
    );

    zip.file(
      'capacitor.config.ts',
      `import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: '${appId}',
  appName: '${appName}',
  webDir: 'www',
  server: {
    url: '${liveOrigin}',
    cleartext: false
  },
  android: {
    allowMixedContent: false
  }
};

export default config;
`
    );

    zip.file(
      'www/index.html',
      `<!doctype html><html><head><meta charset="utf-8"><title>${appName}</title></head><body>Loading ${appName}...</body></html>`
    );

    zip.file(
      'build-apk.sh',
      `#!/usr/bin/env bash
set -e
npm install
npx cap add android
npx cap sync android
cd android
chmod +x gradlew
./gradlew assembleDebug
echo "Installable APK built at: android/app/build/outputs/apk/debug/app-debug.apk"
`
    );

    zip.file(
      'README-RELEASE-v0.1.md',
      `# ${appName} v${versionName} — Android APK Build Kit

## Option A: Automatic GitHub Release APK (Recommended)
This repository already includes \`.github/workflows/release-apk.yml\`.
Push this project to GitHub (\`HaruZaki-Natari/Agent-Haru\`) and GitHub Actions will automatically compile \`Agent-Haru-v${versionName}.apk\` and publish it under **Releases**.

## Option B: Local Build
1. Ensure Node.js 20+ and Android Studio (SDK 34+ & Java 21) are installed.
2. Run:
   \`\`\`bash
   npm install
   npx cap add android
   npx cap sync android
   cd android && ./gradlew assembleDebug
   \`\`\`
3. Install \`android/app/build/outputs/apk/debug/app-debug.apk\` directly on your Android device (or run \`./gradlew assembleRelease\` and sign with your release keystore for Play Store distribution).
`
    );

    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent-haru-android-v${versionName}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Generated agent-haru-android-v${versionName}.zip Capacitor APK build kit.`);
  };

  const exportWorkspaceJson = () => {
    const cleanProviders = providers.map((p) =>
      includeKeysInBackup ? p : { ...p, apiKey: undefined }
    );
    const payload = {
      exportedAt: new Date().toISOString(),
      release: versionName,
      agents,
      providers: cleanProviders,
      plugins,
      mcpServers,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent-haru-pack-v${versionName}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Exported Agent Haru configuration pack.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      onImportBundle(parsed);
      setStatusMsg(`Imported configuration pack from ${file.name}.`);
    } catch {
      setStatusMsg('Invalid configuration JSON file.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Release v{versionName} & Mobile APK Packaging
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Install Agent Haru directly as a standalone Android/iOS/Desktop PWA, trigger the GitHub Actions APK Release workflow, or package commercial Agent preset packs.
          </p>
        </div>

        {/* Readiness Checklist */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Agents', String(agents.length)],
            ['Providers', String(providers.length)],
            ['Active Plugins', String(plugins.filter((p) => p.enabled).length)],
            ['MCP Servers', String(mcpServers.length)],
          ].map(([label, val]) => (
            <div
              key={label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-4"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
              <div className="mt-1 text-2xl font-mono font-semibold text-slate-900 dark:text-slate-100">
                {val}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Card 1: Instant Mobile PWA Install + GitHub Actions & Capacitor Android APK Builder */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Smartphone className="w-4 h-4 text-blue-500" />
                Android APK & GitHub Release
              </div>
              <PWAInstallButton compact />
            </div>

            <div className="rounded-lg border border-blue-500/25 bg-blue-500/5 p-3 text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
              <div className="font-semibold text-blue-600 dark:text-blue-400">
                Auto-APK GitHub Workflow Ready (.github/workflows/release-apk.yml)
              </div>
              <p className="leading-relaxed text-slate-600 dark:text-slate-400">
                Push this project to GitHub and GitHub Actions will automatically compile <code className="font-mono">Agent-Haru-v{versionName}.apk</code> with Android SDK &amp; Capacitor and attach it directly to your GitHub Releases page.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">App Name</label>
                <input
                  type="text"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Package ID</label>
                <input
                  type="text"
                  value={appId}
                  onChange={(e) => setAppId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Version</label>
                <input
                  type="text"
                  value={versionName}
                  onChange={(e) => setVersionName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={downloadAndroidApkProject}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 cursor-pointer"
            >
              <FileArchive className="w-4 h-4" />
              Download Local APK Build Kit (.zip)
            </button>
          </div>

          {/* Card 2: Export / Import Commercial Agent Preset Pack */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131D] p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <PackageCheck className="w-4 h-4 text-emerald-500" />
              Agent Pack Export & Import
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Bundle all your custom Agents, Providers, Plugins, and MCP Server definitions into a portable JSON pack for client delivery or backup.
            </p>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeKeysInBackup}
                onChange={(e) => setIncludeKeysInBackup(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              Include custom provider API keys in export (off by default for safety)
            </label>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={exportWorkspaceJson}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export Pack (.json)
              </button>
              <label className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-4 h-4" />
                Import Pack
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
};
