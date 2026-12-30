import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  VERSION,
  MAX_PROMPTS,
  PREF_DETAILS,
  PREF_STYLES,
  DEFAULT_PREFERENCES,
  normalizePrompts
} from './prompts.mjs';
import {
  DETAIL_GUIDANCE,
  resolveDataDir,
  resolvePluginRoot,
  readPreferences,
  savePreferences,
  formatPreferencesSummary
} from './preferences-store.mjs';

const INLINE_APP_URI = 'ui://next-prompt/inline.html';
const APP_MIME_TYPE = 'text/html;profile=mcp-app';
const INLINE_RESOURCE_META = {
  ui: {
    prefersBorder: false
  },
  'com.google.antigravity/ui': {
    scrollable: false
  }
};

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_HTML_PATH = path.join(SCRIPT_DIR, 'inline.html');

function parseCliArgs(argv) {
  const opts = { dataDir: '', pluginRoot: '' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) {
      opts.dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--data-dir' && i + 1 < argv.length) {
      opts.dataDir = argv[++i];
    } else if (arg.startsWith('--plugin-root=')) {
      opts.pluginRoot = arg.slice('--plugin-root='.length);
    } else if (arg === '--plugin-root' && i + 1 < argv.length) {
      opts.pluginRoot = argv[++i];
    }
  }
  return opts;
}

const cliArgs = parseCliArgs(process.argv.slice(2));
const DATA_DIR = resolveDataDir(cliArgs.dataDir);
const PLUGIN_ROOT = resolvePluginRoot(cliArgs.pluginRoot, path.resolve(SCRIPT_DIR, '..'));

function loadInlineHtml() {
  const overridePath = process.env.NEXT_PROMPT_APP_HTML;
  const htmlPath = overridePath && overridePath.trim() ? overridePath.trim() : DEFAULT_HTML_PATH;
  return fs.readFileSync(htmlPath, 'utf8');
}

const preferencePatchSchema = {
  count: z
    .number()
    .int()
    .min(1)
    .max(MAX_PROMPTS)
    .optional()
    .describe('Number of follow-up options to show (1, 2, 3, or 4).'),
  detail: z
    .enum([...PREF_DETAILS])
    .optional()
    .describe(`Target detail level: brief (${DETAIL_GUIDANCE.brief}), balanced (${DETAIL_GUIDANCE.balanced}), or detailed (${DETAIL_GUIDANCE.detailed})`),
  style: z
    .enum([...PREF_STYLES])
    .optional()
    .describe('Suggestion style: default, engineering, exploratory, or casual.'),
  customNote: z
    .string()
    .optional()
    .describe('Optional single-line guidance (sanitized and capped at 120 chars; empty string clears it).'),
  reset: z
    .boolean()
    .optional()
    .describe('When true, reset all preferences to defaults before applying any other provided fields.')
};

const server = new McpServer(
  {
    name: 'next-prompt',
    version: VERSION
  },
  {
    capabilities: {
      tools: {},
      resources: {}
    }
  }
);

server.registerResource(
  'next-prompt-inline',
  INLINE_APP_URI,
  {
    title: 'Next Prompt Inline Options',
    description: 'Compact inline clickable follow-up prompt chips rendered directly in the main conversation.',
    mimeType: APP_MIME_TYPE,
    _meta: INLINE_RESOURCE_META
  },
  async () => ({
    contents: [
      {
        uri: INLINE_APP_URI,
        mimeType: APP_MIME_TYPE,
        text: loadInlineHtml(),
        _meta: INLINE_RESOURCE_META
      }
    ]
  })
);

server.registerTool(
  'suggest_next_prompts',
  {
    title: 'Next Prompts',
    description: 'Display predicted next user messages as compact clickable pills directly inline in the main conversation according to active preferences. Call once at the end of a turn after giving your full answer.',
    inputSchema: {
      prompts: z
        .array(z.string())
        .min(1)
        .describe('Predicted follow-up messages written strictly in the user voice, ranked most likely first (sliced to the active count preference, up to 4).')
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    _meta: {
      ui: {
        resourceUri: INLINE_APP_URI,
        visibility: ['model']
      }
    }
  },
  async (args = {}) => {
    const preferences = readPreferences(DATA_DIR);
    const prompts = normalizePrompts(args?.prompts, preferences.count);
    const summary = formatPreferencesSummary(preferences);
    if (prompts.length === 0) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: `No non-empty follow-up prompts were provided. Active preferences: ${summary}.`
          }
        ],
        structuredContent: {
          prompts: [],
          preferences
        }
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: `Rendered ${prompts.length} clickable next-prompt option(s) inline. Do not repeat them in prose. Active preferences: ${summary}.`
        }
      ],
      structuredContent: {
        prompts,
        preferences
      }
    };
  }
);

server.registerTool(
  'configure_next_prompts',
  {
    title: 'Configure Next Prompts',
    description: 'Update or reset global next-prompt preferences (count, detail, style, customNote). Persists globally and takes effect starting on the next turn.',
    inputSchema: preferencePatchSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    _meta: {
      ui: {
        visibility: ['model']
      }
    }
  },
  async (args = {}) => {
    const { preferences, ruleSynced } = savePreferences(DATA_DIR, PLUGIN_ROOT, args);
    const summary = formatPreferencesSummary(preferences);
    const syncNote = ruleSynced
      ? 'Synced to plugin rules.'
      : 'Saved to plugin data directory (plugin rules are read-only; active preferences will be echoed on tool calls).';
    return {
      content: [
        {
          type: 'text',
          text: `Saved next-prompt preferences (${summary}). ${syncNote} Applies starting on the next turn.`
        }
      ],
      structuredContent: {
        preferences,
        ruleSynced
      }
    };
  }
);

server.registerTool(
  'app_get_preferences',
  {
    title: 'Get Next Prompt Preferences',
    description: 'Read the currently saved global next-prompt preferences and defaults for the inline settings UI.',
    inputSchema: {},
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    _meta: {
      ui: {
        visibility: ['app']
      }
    }
  },
  async () => {
    const preferences = readPreferences(DATA_DIR);
    return {
      content: [
        {
          type: 'text',
          text: `Active preferences: ${formatPreferencesSummary(preferences)}.`
        }
      ],
      structuredContent: {
        preferences,
        defaults: { ...DEFAULT_PREFERENCES }
      }
    };
  }
);

server.registerTool(
  'app_save_preferences',
  {
    title: 'Save Next Prompt Preferences',
    description: 'Persist global next-prompt preference updates or reset to defaults from the inline settings UI.',
    inputSchema: preferencePatchSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    },
    _meta: {
      ui: {
        visibility: ['app']
      }
    }
  },
  async (args = {}) => {
    const { preferences, ruleSynced } = savePreferences(DATA_DIR, PLUGIN_ROOT, args);
    const summary = formatPreferencesSummary(preferences);
    return {
      content: [
        {
          type: 'text',
          text: `Saved preferences (${summary}). ruleSynced=${ruleSynced}.`
        }
      ],
      structuredContent: {
        preferences,
        defaults: { ...DEFAULT_PREFERENCES },
        ruleSynced
      }
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`next-prompt mcp-server fatal: ${err?.stack || err}\n`);
  process.exit(1);
});
