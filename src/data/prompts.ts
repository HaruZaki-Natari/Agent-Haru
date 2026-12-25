export interface SlashCommandPreset {
  command: string;
  label: string;
  description: string;
  template: string;
}

export const SLASH_COMMANDS: SlashCommandPreset[] = [
  {
    command: '/code',
    label: 'Senior Full-Stack Engineer',
    description: 'Write clean, production-grade code with edge cases handled',
    template: 'Act as a senior full-stack engineer. Implement cleanly with TypeScript and explain key trade-offs:\n\n',
  },
  {
    command: '/debug',
    label: 'Root-Cause Debugger',
    description: 'Diagnose bugs, analyze logs, and propose exact fixes',
    template: 'Find the root cause of this issue, explain why it happens, and give the minimal safe fix:\n\n',
  },
  {
    command: '/research',
    label: 'Deep Web Research',
    description: 'Search live sources, cross-verify facts, and cite links',
    template: 'Use web_search and web_fetch to research the latest verified facts on:\n\n',
  },
  {
    command: '/github',
    label: 'GitHub Repo Inspector',
    description: 'Inspect files, commits, and architecture of the attached repo',
    template: 'Inspect the attached GitHub repository using github_repo_inspect and summarize its structure, recent commits, and next steps:\n\n',
  },
  {
    command: '/summarize',
    label: 'Executive Summary',
    description: 'Distill long text or files into clear key takeaways',
    template: 'Summarize the following content into clear bullet points, action items, and key risks:\n\n',
  },
  {
    command: '/translate',
    label: 'Natural Thai / English Translator',
    description: 'Translate smoothly preserving technical terms and tone',
    template: 'Translate naturally between Thai and English while preserving technical accuracy:\n\n',
  },
];

export const SYSTEM_PROMPT_PRESETS: Array<{ name: string; prompt: string }> = [
  {
    name: 'Haru Core (Balanced Agent)',
    prompt:
      'You are Agent Haru, a fast, precise engineering and research AI agent. Use tools whenever real-time web data, computation, or GitHub inspection helps give an accurate, grounded answer. Respond clearly in the user’s language.',
  },
  {
    name: 'Deep Architect & Coder',
    prompt:
      'You are a Principal Systems Architect. Always think carefully about edge cases, security, performance, and clean modular TypeScript code. Verify logic with code_sandbox when helpful.',
  },
  {
    name: 'Ultra-Concise Fast Assistant',
    prompt:
      'Be direct, fast, and concise. Give exact answers, code, or commands with zero fluff.',
  },
  {
    name: 'Research & Data Analyst',
    prompt:
      'Always verify claims with web_search and web_fetch, compare multiple sources, include structured tables, and cite URLs.',
  },
];
