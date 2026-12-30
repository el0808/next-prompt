# Antigravity Agent Installation Guide

Execute these steps in order to install or upgrade `next-prompt` cleanly from pre-built `dist/` bundles, preserving unrelated plugins and saved preferences.

## 1. Verify Node.js

Run:

```bash
node -v
```

**Completion criterion**: `node -v` prints `v20.x` or newer. If `node` is missing or below v20, stop and ask the user to install Node.js 20+ before retrying.

## 2. Install or Upgrade

Clone the repository into a temporary directory and run `scripts/install-local.mjs` directly (pre-built `dist/` artifacts are committed). The installer prunes legacy files from older versions, copies the clean plugin bundle into `~/.gemini/config/plugins/next-prompt`, and automatically preserves and re-applies any existing `${PLUGIN_DATA}/prefs.json` (default `~/.gemini/antigravity/plugin_data/next-prompt/prefs.json`) into `rules/AGENTS.md`.

macOS / Linux:

```bash
TMP_DIR="$(mktemp -d)" \
  && git clone --depth 1 https://github.com/el0808/next-prompt.git "$TMP_DIR/next-prompt" \
  && node "$TMP_DIR/next-prompt/scripts/install-local.mjs" \
  && rm -rf "$TMP_DIR"
```

Windows (PowerShell):

```powershell
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("next-prompt-" + [System.Guid]::NewGuid().ToString("N"))
git clone --depth 1 https://github.com/el0808/next-prompt.git $tmp
node "$tmp\scripts\install-local.mjs"
Remove-Item -Recurse -Force $tmp
```

Workspace-level alternative: pass `--target-dir=.agents/plugins/next-prompt` only when the user explicitly requests a project-scoped install. Global installs work across all projects immediately; workspace-level installs require trusting that workspace in Antigravity before the plugin loads.

**Completion criterion**: The installer exits `0`, prints `Installed clean next-prompt inline plugin to .../plugins/next-prompt`, and prints either `Preserved and re-applied saved preferences` or `synced default preferences`.

## 3. Verify Runtime Artifacts

Run this verification check against the installed directory (adjust `root` if installed to a custom `--target-dir`):

```bash
node --input-type=module -e '
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";

const root = path.join(os.homedir(), ".gemini", "config", "plugins", "next-prompt");
const required = [
  "plugin.json",
  "mcp_config.json",
  "README.md",
  "assets/logo.svg",
  "rules/AGENTS.md",
  "skills/next-prompt/SKILL.md",
  "dist/mcp-server.mjs",
  "dist/inline.html"
];
for (const rel of required) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
    throw new Error(`Missing or empty artifact: ${rel}`);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));
if (!/^\d+\.\d+\.\d+/.test(String(manifest.version || ""))) throw new Error(`Unexpected version: ${manifest.version}`);

const mcp = JSON.parse(fs.readFileSync(path.join(root, "mcp_config.json"), "utf8"));
const args = mcp?.mcpServers?.["next-prompt-inline"]?.args || [];
if (!args.includes("--data-dir=${PLUGIN_DATA}") || !args.includes("--plugin-root=${PLUGIN_ROOT}")) {
  throw new Error("mcp_config.json missing PLUGIN_DATA or PLUGIN_ROOT args");
}

const rules = fs.readFileSync(path.join(root, "rules", "AGENTS.md"), "utf8");
if (!rules.includes("<!-- next-prompt:prefs:start -->") || !rules.includes("<!-- next-prompt:prefs:end -->")) {
  throw new Error("rules/AGENTS.md missing preference markers");
}

const html = fs.readFileSync(path.join(root, "dist", "inline.html"), "utf8");
if ((html.match(/<!DOCTYPE html>/gi) || []).length !== 1) throw new Error("Invalid DOCTYPE count");
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) throw new Error("Missing inline script");
new vm.Script(m[1], { filename: "inline.html" });

console.log(`Verified next-prompt v${manifest.version} artifacts OK:`, html.length, "bytes");
'
```

**Completion criterion**: Command exits `0` and prints `Verified next-prompt v... artifacts OK`.

## 4. Refresh MCP Server (with Sandbox Fallback)

When `ANTIGRAVITY_CSRF_TOKEN` is present in the environment, refresh the MCP server so updates load immediately:

```bash
curl -sf -H "Content-Type: application/json" \
  -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
  -d '{"serverName": "next-prompt_next-prompt-inline"}' \
  "http://${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}/exa.language_server_pb.LanguageServerService/RefreshMcpServers"
```

Strict terminal sandbox fallback: if `ANTIGRAVITY_CSRF_TOKEN` is absent or the sandbox blocks localhost HTTP connections (such as connection refused or operation not permitted), skip this refresh and continue — Antigravity discovers and reloads the plugin automatically on the next turn (or from **Customizations → Installed → Next Prompt**).

**Completion criterion**: Either the refresh returns `{}` or it is skipped because `ANTIGRAVITY_CSRF_TOKEN` is absent or localhost HTTP is blocked by the terminal sandbox.

## 5. Report to the User

Share a concise confirmation covering:

- Install path (`~/.gemini/config/plugins/next-prompt/` or the chosen workspace path) and whether existing preferences from `prefs.json` were preserved.
- Management link: `[Next Prompt](customization://next-prompt)`.
- Next-turn activation: the rule and inline MCP App activate starting on the **next conversation turn** with no app restart required (plus a note to trust the workspace if installed under `.agents/plugins/next-prompt`).

**Completion criterion**: Response includes the install path, management link, preference status, and next-turn activation note.
