import {
  AgentProfile,
  GithubWorkspaceConfig,
  McpServerConfig,
  PluginDefinition,
  ProviderConfig,
} from '../types';

export const DEFAULT_PROVIDERS: ProviderConfig[] = [
  {
    id: 'builtin-gemini-helium',
    name: 'Gemini Helium (Fast Built-in)',
    type: 'gemini_builtin',
    baseUrl: 'server://gemini',
    model: 'gemini-helium',
    thinkingLevel: 'low',
    enableGoogleSearch: false,
    enableUrlContext: false,
    timeoutMs: 30000,
    isDefault: true,
  },
  {
    id: 'builtin-gemini-hydrogen',
    name: 'Gemini 4 Hydrogen (Reasoning)',
    type: 'gemini_builtin',
    baseUrl: 'server://gemini',
    model: 'gemini-4-hydrogen',
    thinkingLevel: 'medium',
    enableGoogleSearch: true,
    enableUrlContext: true,
    timeoutMs: 45000,
  },
  {
    id: 'builtin-gemini-lite',
    name: 'Gemini 3.5 Flash Lite (Turbo)',
    type: 'gemini_builtin',
    baseUrl: 'server://gemini',
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
    timeoutMs: 20000,
  },
];

export const PROVIDER_TEMPLATES: Array<Omit<ProviderConfig, 'id'>> = [
  {
    name: 'OpenAI (Custom Key)',
    type: 'openai_compatible',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    temperature: 0.3,
    maxTokens: 4096,
    timeoutMs: 30000,
  },
  {
    name: 'Groq Ultra-Fast LPU',
    type: 'openai_compatible',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    temperature: 0.3,
    maxTokens: 4096,
    timeoutMs: 20000,
  },
  {
    name: 'DeepSeek API',
    type: 'openai_compatible',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    temperature: 0.3,
    maxTokens: 4096,
    timeoutMs: 35000,
  },
  {
    name: 'OpenRouter Gateway',
    type: 'openai_compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
    temperature: 0.3,
    maxTokens: 4096,
    timeoutMs: 35000,
  },
  {
    name: 'Anthropic Claude',
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-3-5-sonnet-latest',
    maxTokens: 4096,
    timeoutMs: 40000,
  },
  {
    name: 'Google Gemini (Own Key)',
    type: 'gemini_custom',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-helium',
    thinkingLevel: 'low',
    timeoutMs: 30000,
  },
  {
    name: 'Custom HTTP JSON Endpoint',
    type: 'custom_http',
    baseUrl: 'https://api.example.com/v1/generate',
    model: 'custom-model',
    timeoutMs: 30000,
  },
];

export const DEFAULT_PLUGINS: PluginDefinition[] = [
  {
    id: 'builtin-web-search',
    name: 'web_search',
    description: 'Search the live web for up-to-date information, documentation, and news.',
    category: 'Web',
    enabled: true,
    mode: 'builtin',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query keywords' },
      },
      required: ['query'],
    },
  },
  {
    id: 'builtin-web-fetch',
    name: 'web_fetch',
    description: 'Fetch and extract clean text content from any public HTTP/HTTPS webpage URL.',
    category: 'Web',
    enabled: true,
    mode: 'builtin',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public https:// or http:// URL to read' },
      },
      required: ['url'],
    },
  },
  {
    id: 'builtin-http-request',
    name: 'http_request',
    description: 'Make live REST HTTP calls (GET, POST, PUT, DELETE) to public JSON APIs.',
    category: 'Network',
    enabled: true,
    mode: 'builtin',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Target API endpoint URL' },
        method: {
          type: 'string',
          description: 'HTTP method',
          enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        },
        body: { type: 'string', description: 'Optional JSON string body' },
      },
      required: ['url'],
    },
  },
  {
    id: 'builtin-code-sandbox',
    name: 'code_sandbox',
    description: 'Execute JavaScript snippets inside an isolated VM sandbox and return stdout + result.',
    category: 'Compute',
    enabled: true,
    mode: 'builtin',
    parameters: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'JavaScript body to execute. Use `return ...;` to return a computed value.',
        },
      },
      required: ['code'],
    },
  },
  {
    id: 'builtin-datetime',
    name: 'datetime_now',
    description: 'Get current timestamp and formatted date/time for any IANA timezone.',
    category: 'System',
    enabled: true,
    mode: 'builtin',
    parameters: {
      type: 'object',
      properties: {
        timezone: { type: 'string', description: 'IANA timezone e.g. Asia/Bangkok or UTC' },
      },
    },
  },
  {
    id: 'builtin-memory',
    name: 'workspace_memory',
    description: 'Read, write, or list persistent key-value memory entries for this Agent workspace.',
    category: 'Memory',
    enabled: true,
    mode: 'builtin',
    parameters: {
      type: 'object',
      properties: {
        operation: { type: 'string', description: 'Operation', enum: ['list', 'get', 'set'] },
        key: { type: 'string', description: 'Memory key name' },
        value: { type: 'string', description: 'Value to store when operation is set' },
      },
      required: ['operation'],
    },
  },
];

export const PLUGIN_GALLERY_PRESETS: PluginDefinition[] = [
  {
    id: 'preset-open-meteo',
    name: 'get_weather_forecast',
    description: 'Fetch real-time weather forecast from Open-Meteo for latitude and longitude.',
    category: 'Weather',
    enabled: true,
    mode: 'webhook',
    isPreset: true,
    parameters: {
      type: 'object',
      properties: {
        latitude: { type: 'number', description: 'Latitude e.g. 13.7563 for Bangkok' },
        longitude: { type: 'number', description: 'Longitude e.g. 100.5018 for Bangkok' },
      },
      required: ['latitude', 'longitude'],
    },
    webhook: {
      url: 'https://api.open-meteo.com/v1/forecast?latitude={{latitude}}&longitude={{longitude}}&current=temperature_2m,relative_humidity_2m,wind_speed_10m',
      method: 'GET',
    },
  },
  {
    id: 'preset-coingecko',
    name: 'get_crypto_price',
    description: 'Get live cryptocurrency spot prices in USD and THB via CoinGecko.',
    category: 'Finance',
    enabled: true,
    mode: 'webhook',
    isPreset: true,
    parameters: {
      type: 'object',
      properties: {
        coin_id: { type: 'string', description: 'CoinGecko ID e.g. bitcoin, ethereum, solana' },
      },
      required: ['coin_id'],
    },
    webhook: {
      url: 'https://api.coingecko.com/api/v3/simple/price?ids={{coin_id}}&vs_currencies=usd,thb&include_24hr_change=true',
      method: 'GET',
    },
  },
  {
    id: 'preset-wikipedia',
    name: 'wikipedia_lookup',
    description: 'Look up factual article summaries directly from Wikipedia REST API.',
    category: 'Knowledge',
    enabled: true,
    mode: 'webhook',
    isPreset: true,
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Exact Wikipedia page title e.g. Model_Context_Protocol' },
      },
      required: ['topic'],
    },
    webhook: {
      url: 'https://en.wikipedia.org/api/rest_v1/page/summary/{{topic}}',
      method: 'GET',
    },
  },
  {
    id: 'preset-fx-rates',
    name: 'get_fx_rates',
    description: 'Retrieve live foreign exchange rates for any base currency code (USD, THB, JPY, EUR).',
    category: 'Finance',
    enabled: true,
    mode: 'webhook',
    isPreset: true,
    parameters: {
      type: 'object',
      properties: {
        base: { type: 'string', description: '3-letter ISO currency code e.g. USD' },
      },
      required: ['base'],
    },
    webhook: {
      url: 'https://open.er-api.com/v6/latest/{{base}}',
      method: 'GET',
    },
  },
  {
    id: 'preset-js-json-stats',
    name: 'analyze_numeric_array',
    description: 'Compute sum, mean, min, max, and median on an array of numbers in JS sandbox.',
    category: 'Data',
    enabled: true,
    mode: 'javascript',
    isPreset: true,
    parameters: {
      type: 'object',
      properties: {
        numbers: { type: 'array', description: 'Array of numbers to analyze' },
      },
      required: ['numbers'],
    },
    jsCode: `const nums = Array.isArray(args.numbers) ? args.numbers.map(Number).filter(n => !Number.isNaN(n)) : [];
if (nums.length === 0) return { error: "No valid numbers provided" };
const sorted = [...nums].sort((a, b) => a - b);
const sum = nums.reduce((a, b) => a + b, 0);
const mid = Math.floor(sorted.length / 2);
const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
return { count: nums.length, sum, mean: sum / nums.length, min: sorted[0], max: sorted[sorted.length - 1], median };`,
  },
];

export const DEFAULT_MCP_SERVERS: McpServerConfig[] = [];

export const DEFAULT_GITHUB_CONFIG: GithubWorkspaceConfig = {
  repo: 'HaruZaki-Natari/Agent-Haru',
  branch: 'main',
  token: '',
  autoAttachTools: true,
};

export const DEFAULT_AGENTS: AgentProfile[] = [
  {
    id: 'agent-haru-turbo',
    name: 'Haru Core',
    role: 'High-Speed Autonomous Agent',
    systemInstruction:
      'You are Agent Haru, a fast, precise engineering and research AI agent. Use tools whenever real-time web data, computation, or GitHub inspection helps give an accurate, grounded answer. Respond clearly and concisely in the user’s language.',
    providerId: 'builtin-gemini-helium',
    enabledPluginIds: DEFAULT_PLUGINS.map((p) => p.id),
    enabledMcpIds: [],
    turboMode: true,
    parallelTools: true,
    maxSteps: 6,
  },
  {
    id: 'agent-haru-coder',
    name: 'Haru Architect',
    role: 'GitHub & Systems Engineer',
    systemInstruction:
      'You are Haru Architect, specializing in codebase analysis, GitHub repository inspection, API debugging, and JavaScript verification. Always inspect real repository files via github_repo_inspect or validate logic in code_sandbox before answering.',
    providerId: 'builtin-gemini-hydrogen',
    enabledPluginIds: [
      'builtin-code-sandbox',
      'builtin-web-fetch',
      'builtin-http-request',
      'builtin-memory',
    ],
    enabledMcpIds: [],
    turboMode: false,
    parallelTools: true,
    maxSteps: 8,
  },
];
