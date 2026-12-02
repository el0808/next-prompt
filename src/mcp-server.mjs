import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { MAX_PROMPTS, MAX_PROMPT_LENGTH, normalizePrompts } from './prompts.mjs';

const INLINE_APP_URI = 'ui://next-prompt/inline.html';
const APP_MIME_TYPE = 'text/html;profile=mcp-app';
const VERSION = '1.1.0';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_HTML_PATH = path.join(SCRIPT_DIR, 'inline.html');

function loadInlineHtml() {
  const overridePath = process.env.NEXT_PROMPT_APP_HTML;
  const htmlPath = overridePath && overridePath.trim() ? overridePath.trim() : DEFAULT_HTML_PATH;
  return fs.readFileSync(htmlPath, 'utf8');
}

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
    _meta: {
      ui: {
        prefersBorder: false
      }
    }
  },
  async () => ({
    contents: [
      {
        uri: INLINE_APP_URI,
        mimeType: APP_MIME_TYPE,
        text: loadInlineHtml(),
        _meta: {
          ui: {
            prefersBorder: false
          }
        }
      }
    ]
  })
);

server.registerTool(
  'suggest_next_prompts',
  {
    title: 'Next Prompts',
    description: 'Display 1 to 3 predicted next user messages as compact clickable pills directly inline in the main conversation. Call once at the end of a turn after giving your full answer.',
    inputSchema: {
      prompts: z
        .array(z.string().trim().min(1).max(MAX_PROMPT_LENGTH))
        .min(1)
        .max(MAX_PROMPTS)
        .describe('1 to 3 predicted follow-up messages written strictly in the user voice, ranked most likely first.')
    },
    _meta: {
      ui: {
        resourceUri: INLINE_APP_URI,
        visibility: ['model']
      }
    }
  },
  async (args = {}) => {
    const prompts = normalizePrompts(args?.prompts);
    if (prompts.length === 0) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: 'No non-empty follow-up prompts were provided.'
          }
        ],
        structuredContent: {
          prompts: []
        }
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: `Rendered ${prompts.length} clickable next-prompt option(s) inline. Do not repeat them in prose.`
        }
      ],
      structuredContent: {
        prompts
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
