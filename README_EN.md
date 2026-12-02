<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Next Prompt Logo" />
  <h1>Next Prompt</h1>
  <p><strong>Official-spec inline next-prompt prediction plugin for Google Antigravity</strong></p>
  <p>Zero API Keys | Active Conversation Model | Inline Clickable Pills | macOS / Linux / Windows</p>
  <p><a href="README.md">简体中文</a> | <strong>English</strong></p>
</div>

---

## Preview

<table>
  <tr>
    <th width="50%">Light Theme (One-Click Inline Pills)</th>
    <th width="50%">Dark Theme (Inline Quick-Edit Bar)</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/preview-light.png" alt="Next Prompt Light Theme Preview" width="100%" />
    </td>
    <td>
      <img src="docs/images/preview-dark.png" alt="Next Prompt Dark Theme Preview" width="100%" />
    </td>
  </tr>
</table>

> These previews are rendered directly from the bundled `dist/inline.html`. You can swap `docs/images/preview-light.png` and `docs/images/preview-dark.png` with full Antigravity window screenshots at any time.

---

## What It Does

**Next Prompt** is a lightweight plugin built strictly on Google Antigravity's official customization primitives (`Rule` + `Skill` + `Inline MCP App`):

- **Zero External API Keys**: Uses the active conversation's own model and full context to predict 1 to 3 follow-up prompts at the end of every turn.
- **Inline in the Main Chat (No Side Pane)**: Renders a compact row of clickable follow-up pills right beneath each response without breaking your reading flow.
- **One-Click Send + Inline Tweak**:
  - Click any pill to send it straight into the active conversation via the official MCP App `sendMessage` API;
  - Click the edit button (`改`) on the right side of a pill to expand a single-line inline editor (`Enter` to send, `Escape` to cancel).
- **Theme & Strict CSP Safe**: Automatically tracks Antigravity's light/dark theme tokens and auto-resize height, ships as a self-contained HTML bundle with zero external CDN requests, and never patches the Antigravity binary.

---

## Quick Install

> **Prerequisites**: Google Antigravity and Node.js `>= 20`. Pre-built `dist/` bundles are committed to this repository, so **installation requires neither `npm install` nor a build step**.

### Option 1: Ask Antigravity to Install Automatically (Recommended)

Paste this prompt into Antigravity (works on macOS, Linux, and Windows):

> Please install the Antigravity plugin Next Prompt from https://github.com/el0808/next-prompt . Read `docs/INSTALL_AGENT.md` first, install it cleanly into my global plugins directory while preserving my existing plugins and settings, verify the installed bundle, and share the management link.

### Option 2: Install via `agy` CLI

If you use the Antigravity CLI (`agy`):

```bash
agy plugin install https://github.com/el0808/next-prompt
```

### Option 3: One-Line Terminal Install

**macOS / Linux:**

```bash
TMP_DIR="$(mktemp -d)" \
  && git clone --depth 1 https://github.com/el0808/next-prompt.git "$TMP_DIR/next-prompt" \
  && node "$TMP_DIR/next-prompt/scripts/install-local.mjs" \
  && rm -rf "$TMP_DIR"
```

**Windows (PowerShell):**

```powershell
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("next-prompt-" + [System.Guid]::NewGuid().ToString("N"))
git clone --depth 1 https://github.com/el0808/next-prompt.git $tmp
node "$tmp\scripts\install-local.mjs"
Remove-Item -Recurse -Force $tmp
```

> You can also clone directly into `~/.gemini/config/plugins/next-prompt` (global) or `.agents/plugins/next-prompt` inside a single repository (workspace-scoped).

---

## Usage

1. **No restart required**: Antigravity discovers the plugin automatically and activates it starting on your next conversation turn.
2. Chat normally. After each answer, 1 to 3 clickable follow-up pills appear inline:
   - **Click a pill** to send that follow-up message immediately;
   - **Click `改`** to edit the wording inline and press `Enter` to send;
   - Or invoke `/next-prompt` explicitly at any time.
3. **Toggle or Uninstall**: Open **Customizations → Installed → Next Prompt** in the Antigravity sidebar to disable or uninstall at any time, or simply tell the agent to pause suggestions during a session.

---

## Customization

| What to Adjust | Where to Edit | Notes |
| :--- | :--- | :--- |
| **Suggestion count, length, tone** | `~/.gemini/config/plugins/next-prompt/rules/AGENTS.md` | Edit the prompt rule directly (e.g. always emit 2 items, shorter phrasing, coding-focused tone); applies on the next turn |
| **Hard caps (count / length)** | `src/prompts.mjs` | Defaults: `MAX_PROMPTS = 4`, `MAX_PROMPT_LENGTH = 140`; rebuild with `npm run install-local` |
| **Layout & styling** | `src/ui/inline.html` | Customize spacing, radii, or switch to stacked rows; set `NEXT_PROMPT_APP_HTML` during development for live HTML reload |

---

## Local Development & Tests

```bash
git clone https://github.com/el0808/next-prompt.git
cd next-prompt
npm install
npm run build
npm test
npm run install-local
```

Test coverage:
- `test/mcp-protocol.test.mjs`: End-to-end stdio JSON-RPC test against the bundled `dist/mcp-server.mjs`.
- `test/inline-ui.test.mjs`: Syntax verification + real headless Chrome E2E tests under strict CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`) covering the MCP App handshake, light/dark theme switching, click-to-send, edit-to-send, capability gating, and cancellation handling.

---

## Repository Layout

```text
next-prompt/
├── plugin.json               # Antigravity plugin manifest
├── mcp_config.json           # Cross-platform MCP server config (node)
├── assets/logo.svg           # Plugin icon
├── rules/AGENTS.md           # Always-on inline prediction rule
├── skills/next-prompt/       # /next-prompt slash command skill
├── docs/
│   ├── INSTALL_AGENT.md      # Agent-first installation runbook
│   └── images/               # Light & dark preview screenshots
├── src/
│   ├── prompts.mjs           # Shared prompt normalization & deduplication
│   ├── mcp-server.mjs        # MCP App server (suggest_next_prompts + ui:// resource)
│   └── ui/
│       ├── inline.html       # Inline pill styles and HTML template
│       └── inline.js         # MCP Apps SDK client logic
├── dist/                     # Pre-built bundles for zero-dependency install
├── scripts/
│   ├── build.mjs             # esbuild single-file bundler + syntax validation
│   └── install-local.mjs     # Clean installer with legacy-file pruning
└── test/                     # Protocol and headless Chrome E2E test suites
```

## License

[MIT](LICENSE)
