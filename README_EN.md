<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Next Prompt Logo" />
  <h1>Next Prompt</h1>
  <p><strong>Official-spec inline next-prompt prediction plugin for Google Antigravity</strong></p>
  <p>Zero API Keys | Active Conversation Model | Headerless Inline Pills + Settings Drawer | macOS / Linux / Windows</p>
  <p><a href="README.md">简体中文</a> | <strong>English</strong></p>
</div>

---

## Preview

<table>
  <tr>
    <th width="50%">Light Theme (Headerless Compact Pills + Trailing ⚙, zh-CN)</th>
    <th width="50%">Dark Theme (Expanded ⚙ Settings Drawer, en-US)</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/preview-light.png" alt="Next Prompt Light Theme Preview" width="100%" />
    </td>
    <td>
      <img src="docs/images/preview-dark.png" alt="Next Prompt Dark Theme Settings Drawer Preview" width="100%" />
    </td>
  </tr>
</table>

> These previews are rendered directly from the bundled `dist/inline.html`. You can replace `docs/images/preview-light.png` and `docs/images/preview-dark.png` with full Antigravity window screenshots at any time.

---

## What's Inside (v1.2.0)

**Next Prompt** is built strictly on Google Antigravity's official plugin primitives (`Rule` + `Skill` + `Inline MCP App`) with zero external API calls and zero binary patching:

- **Zero External API Keys**: Reuses the active conversation's own model and full context at the end of each turn with zero extra model requests.
- **Headerless Compact Inline Pills**: Removes the permanent top header so pills and a trailing `⚙` trigger sit seamlessly beneath each answer. Declares `scrollable: false` (`com.google.antigravity/ui`) and `prefersBorder: false` so wrapping pills or expanding the drawer never flashes internal scrollbars.
- **One-Click Send + Inline Tweak**:
  - Click any pill to send it directly into the active conversation via the official MCP App `sendMessage` API;
  - Click `Edit` (`改` in Chinese) on the right side of a pill to open a single-line inline editor (`Enter` to send, `Escape` to cancel).
- **Dual-Entry Global Preferences (Applied Next Turn)**:
  - **Inline `⚙` Drawer**: Click `⚙` at the end of the pill row to configure **Count (`1 / 2 / 3 / 4`)**, **Detail (`Brief / Balanced / Detailed`)**, **Style (`Default / Engineering / Exploratory / Casual`)**, and an optional **single-line Note (up to 120 chars)** with Save, Clear, and Reset. Preset buttons save immediately with a subtle `Saved (next turn)` status.
  - **Natural Language**: Ask the agent directly in chat (for example, "Switch next-prompt suggestions to 2 detailed engineering prompts" or "Reset next-prompt settings to defaults") to invoke `configure_next_prompts`.
- **Zero-Popup Auto Mode on Antigravity v2.43.0+**: `suggest_next_prompts` declares `readOnlyHint: true` (plus `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`) for automatic approval on personal accounts in Auto mode.
- **Automatic Chinese / English Locale Switching**: Tracks the host `locale` (and live `host-context-changed` updates) to switch all buttons, drawer labels, and status messages between Simplified Chinese and English alongside light/dark theme tokens.
- **Upgrade-Preserving Persistence**: Preferences persist globally in `${PLUGIN_DATA}/prefs.json`, and `scripts/install-local.mjs` automatically preserves and re-applies existing preferences into `rules/AGENTS.md` on every upgrade.

---

## Quick Install

> **Prerequisites**: Google Antigravity and Node.js `>= 20`. Pre-built `dist/` bundles are committed to this repository, so **installation requires neither `npm install` nor a build step**.

### Option 1: Ask Antigravity to Install Automatically (Recommended)

Paste this prompt into Antigravity (works on macOS, Linux, and Windows):

> Please install the Antigravity plugin Next Prompt from https://github.com/el0808/next-prompt . Read `docs/INSTALL_AGENT.md` first, install it cleanly into my global plugins directory while preserving my existing plugins and preferences, verify the installed bundle, and share the management link.

### Option 2: Install via `agy` CLI

If you use the Antigravity CLI (`agy`):

```bash
agy plugin install https://github.com/el0808/next-prompt
```

### Option 3: One-Line Terminal Install or Upgrade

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

> `scripts/install-local.mjs` prunes legacy files from older versions, copies the clean v1.2.0 bundle, and automatically re-applies any saved preferences from `${PLUGIN_DATA}/prefs.json`. You can also clone directly into `~/.gemini/config/plugins/next-prompt` (global) or `.agents/plugins/next-prompt` inside a repository (workspace-scoped).

---

## Permissions

| Mode / Setting | Behavior & Recommended Setup |
| :--- | :--- |
| **Turbo** | Runs automatically with zero popups. |
| **Auto (Antigravity v2.43.0+ personal accounts)** | `suggest_next_prompts` is auto-approved with zero popups via `readOnlyHint: true`. Explicit natural-language preference updates via `configure_next_prompts` declare `readOnlyHint: false` so disk writes remain transparent. |
| **Request Review** | Add a single Allow rule `next-prompt_next-prompt-inline/suggest_next_prompts` under **Settings → Permissions → Tool permissions → MCP tools** for zero popups without switching to Turbo. |
| **Workspace Trust** | Global installation (`~/.gemini/config/plugins/next-prompt`) works across all projects immediately. Workspace-level installation (`.agents/plugins/next-prompt`) requires trusting that workspace first before Antigravity loads the plugin. |

---

## Usage & Preferences

1. **No restart required**: Antigravity discovers the plugin automatically and activates it starting on your next conversation turn.
2. Chat normally. After each answer, a compact row of clickable follow-up pills appears inline:
   - **Click a pill** to send that follow-up message immediately;
   - **Click `Edit` (`改`)** to tweak the wording inline and press `Enter` to send (`Escape` to cancel);
   - **Click trailing `⚙`** to open the inline settings drawer and adjust global preferences (preset clicks auto-save; press `Enter` or click `Save` for custom notes);
   - Or invoke `/next-prompt` explicitly, or tell the agent in chat how you want predictions configured (`configure_next_prompts`).
3. **Preference Options**:

| Setting | Options | Default | Notes |
| :--- | :--- | :--- | :--- |
| **Count (`count`)** | `1` / `2` / `3` / `4` | `3` | Number of pills displayed; extra items are sliced server-side |
| **Detail (`detail`)** | `brief` / `balanced` / `detailed` | `balanced` | Brief (6–18 chars), Balanced (15–45 chars), Detailed (45–120 chars; 200-char hard cap) |
| **Style (`style`)** | `default` / `engineering` / `exploratory` / `casual` | `default` | Steers follow-up direction and tone |
| **Custom Note (`customNote`)** | Up to 120 chars, single line | Empty | Newlines and leading Markdown markers are sanitized automatically |

4. **Toggle or Uninstall**: Open **Customizations → Installed → Next Prompt** in the Antigravity sidebar to disable or uninstall at any time, or ask the agent to pause suggestions during a session.

> **Advanced Customization**: Saved preferences live in `~/.gemini/antigravity/plugin_data/next-prompt/prefs.json` (`${PLUGIN_DATA}/prefs.json`) and sync into the managed block inside `rules/AGENTS.md`. To change hard caps (`MAX_PROMPTS = 4`, `MAX_PROMPT_LENGTH = 200` in `src/prompts.mjs`) or styling (`src/ui/inline.html`), rebuild with `npm run install-local` (or set `NEXT_PROMPT_APP_HTML` for live local HTML reload during development).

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

Test suites (21 tests total, enforced in GitHub Actions CI):
- `test/mcp-protocol.test.mjs`: End-to-end stdio JSON-RPC tests against the bundled `dist/mcp-server.mjs` covering all 4 tools, read-only/write annotations, `scrollable: false`, preference persistence, rule syncing, read-only rule degradation, and reset.
- `test/inline-ui.test.mjs`: Syntax verification + real headless Chrome E2E tests under strict CSP (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`) covering the headerless layout, live `zh-CN`/`en-US` locale switching, settings drawer hydration/saving, click-to-send, edit-to-send, capability gating, and cancellation handling.
- `test/install-local.test.mjs`: Isolated temp-directory installer tests verifying legacy-file pruning and upgrade-safe preference preservation.

---

## Repository Layout

```text
next-prompt/
├── .github/workflows/ci.yml  # GitHub Actions build-integrity and full-test CI
├── plugin.json               # Antigravity plugin manifest
├── mcp_config.json           # Cross-platform MCP server config (PLUGIN_DATA / PLUGIN_ROOT)
├── assets/logo.svg           # Plugin icon
├── rules/AGENTS.md           # Always-on prediction rule with managed Active Preferences block
├── skills/next-prompt/       # /next-prompt slash command and preference configuration skill
├── docs/
│   ├── INSTALL_AGENT.md      # Agent-first installation runbook
│   ├── specs/                # Version specifications (v1.2.0)
│   └── images/               # Light & dark 2x rendered preview screenshots
├── src/
│   ├── prompts.mjs           # Shared version constant, preference model & prompt normalization
│   ├── preferences-store.mjs # Atomic prefs.json storage & rules/AGENTS.md block sync
│   ├── mcp-server.mjs        # MCP App server (4 tools + non-scrollable ui:// resource)
│   └── ui/
│       ├── inline.html       # Headerless pill row & collapsible settings drawer template
│       └── inline.js         # MCP Apps SDK client logic & zh/en i18n
├── dist/                     # Pre-built bundles for zero-dependency install
├── scripts/
│   ├── build.mjs             # esbuild single-file bundler + syntax validation
│   └── install-local.mjs     # Clean installer (prunes legacy files, preserves prefs.json)
└── test/
    ├── mcp-protocol.test.mjs # Bundled server stdio JSON-RPC protocol tests
    ├── inline-ui.test.mjs    # Strict-CSP headless Chrome E2E UI tests
    └── install-local.test.mjs# Local installer & upgrade-preservation tests
```

## License

[MIT](LICENSE)
