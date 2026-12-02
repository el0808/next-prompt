# Antigravity Agent Installation Guide

Follow these steps in order to install or upgrade the `next-prompt` plugin cleanly without running `npm install` or modifying unrelated plugins or settings.

## Prerequisites

1. Verify Node.js (`>= 20`) is available:
   ```bash
   node -v
   ```
   **Completion criterion**: `node -v` prints `v20.x` or newer. If `node` is missing or below v20, stop and ask the user to install Node.js 20+ before retrying.

## Install or Upgrade

2. Clone the repository into a temporary directory and run the bundled installer (pre-built `dist/` artifacts are committed, so `npm install` is unnecessary):
   ```bash
   TMP_DIR="$(mktemp -d)"
   git clone --depth 1 https://github.com/el0808/next-prompt.git "$TMP_DIR/next-prompt"
   node "$TMP_DIR/next-prompt/scripts/install-local.mjs"
   rm -rf "$TMP_DIR"
   ```
   On Windows (PowerShell):
   ```powershell
   $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("next-prompt-" + [System.Guid]::NewGuid().ToString("N"))
   git clone --depth 1 https://github.com/el0808/next-prompt.git "$tmp"
   node "$tmp\scripts\install-local.mjs"
   Remove-Item -Recurse -Force "$tmp"
   ```
   **Completion criterion**: The installer exits `0` and prints `Installed clean next-prompt inline plugin to .../plugins/next-prompt`.

## Verify

3. Confirm all required files exist in `~/.gemini/config/plugins/next-prompt/`:
   - `plugin.json`
   - `mcp_config.json`
   - `rules/AGENTS.md`
   - `skills/next-prompt/SKILL.md`
   - `dist/mcp-server.mjs`
   - `dist/inline.html`

   Verify `dist/inline.html` has exactly one `<!DOCTYPE html>` and syntactically valid JavaScript:
   ```bash
   node -e '
   import fs from "node:fs";
   import os from "node:os";
   import path from "node:path";
   import vm from "node:vm";
   const p = path.join(os.homedir(), ".gemini", "config", "plugins", "next-prompt", "dist", "inline.html");
   const html = fs.readFileSync(p, "utf8");
   if ((html.match(/<!DOCTYPE html>/gi) || []).length !== 1) throw new Error("Invalid DOCTYPE count");
   const m = html.match(/<script>([\s\S]*)<\/script>/);
   if (!m) throw new Error("Missing inline script");
   new vm.Script(m[1], { filename: "inline.html" });
   console.log("Verified inline.html OK:", html.length, "bytes");
   '
   ```
   **Completion criterion**: Command exits `0` and prints `Verified inline.html OK`.

4. If `ANTIGRAVITY_CSRF_TOKEN` is set in the shell environment, refresh the plugin MCP server so Antigravity picks up updates immediately:
   ```bash
   curl -sf -H "Content-Type: application/json" \
     -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
     -d '{"serverName": "next-prompt_next-prompt-inline"}' \
     "http://${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}/exa.language_server_pb.LanguageServerService/RefreshMcpServers"
   ```
   **Completion criterion**: Either the refresh returns `{}` or `ANTIGRAVITY_CSRF_TOKEN` is absent (in which case Antigravity auto-discovers the plugin on its own).

## Report to the User

5. Tell the user:
   - Installation succeeded and where the plugin lives (`~/.gemini/config/plugins/next-prompt/`).
   - Provide the management link `[Next Prompt](customization://next-prompt)` so they can toggle or uninstall it anytime.
   - Note that the rule and inline MCP App take effect starting from the **next conversation turn** (no app restart required).
