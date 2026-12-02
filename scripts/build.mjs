import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

async function build() {
  fs.mkdirSync(DIST, { recursive: true });

  // 1. Bundle MCP server (SDK + zod) into a standalone ESM file
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'mcp-server.mjs')],
    outfile: path.join(DIST, 'mcp-server.mjs'),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    banner: {
      js: "import { createRequire as __npCreateRequire } from 'node:module'; const require = __npCreateRequire(import.meta.url);"
    },
    minify: false
  });

  // 2. Bundle inline MCP App client JS and embed into dist/inline.html
  const uiResult = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'ui', 'inline.js')],
    bundle: true,
    write: false,
    platform: 'browser',
    target: 'es2022',
    format: 'iife',
    minify: true
  });

  const bundledJs = uiResult.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
  // Validate bundled JS syntax before embedding so broken output never ships silently.
  new vm.Script(bundledJs, { filename: 'inline.bundle.js' });

  const templateHtml = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'inline.html'), 'utf8');
  const marker = '<!--__NEXT_PROMPT_INLINE_SCRIPT__-->';
  const markerIdx = templateHtml.indexOf(marker);
  if (markerIdx === -1) {
    throw new Error(`Missing script placeholder ${marker} in src/ui/inline.html`);
  }

  // Use explicit slicing instead of String.prototype.replace so `$` patterns
  // (such as `` $` `` inside bundled zod regexes) are never expanded.
  const finalHtml =
    templateHtml.slice(0, markerIdx) +
    `<script>${bundledJs}</script>` +
    templateHtml.slice(markerIdx + marker.length);

  fs.writeFileSync(path.join(DIST, 'inline.html'), finalHtml, 'utf8');

  console.log('Built next-prompt inline dist artifacts:', {
    mcpServerBytes: fs.statSync(path.join(DIST, 'mcp-server.mjs')).size,
    inlineHtmlBytes: fs.statSync(path.join(DIST, 'inline.html')).size
  });
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
