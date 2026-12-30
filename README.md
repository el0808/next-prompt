<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Next Prompt Logo" />
  <h1>Next Prompt</h1>
  <p><strong>Antigravity 官方规范内联下一句预测插件</strong></p>
  <p>零 API Key | 100% 复用当前对话模型 | 极简无标题栏胶囊 + 内联偏好设置 | macOS / Linux / Windows</p>
  <p><strong>简体中文</strong> | <a href="README_EN.md">English</a></p>
</div>

---

## 效果预览

<table>
  <tr>
    <th width="50%">浅色主题（极简无标题栏胶囊 + 尾随 ⚙ 入口，中文界面）</th>
    <th width="50%">深色主题（展开 ⚙ 内联偏好设置抽屉，英文界面）</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/preview-light.png" alt="浅色主题内联候选预览" width="100%" />
    </td>
    <td>
      <img src="docs/images/preview-dark.png" alt="深色主题内联偏好设置抽屉预览" width="100%" />
    </td>
  </tr>
</table>

> 以上预览图由仓库内置 `dist/inline.html` 实渲染生成；如需替换成完整客户端实拍截图，直接覆盖 `docs/images/preview-light.png` 与 `docs/images/preview-dark.png` 即可。

---

## 核心特性（v1.2.0）

**Next Prompt** 基于 Antigravity 官方插件规范（`Rule` + `Skill` + `Inline MCP App`）构建，零外部接口调用、不修改客户端本体：

- **零 API Key，复用当前对话模型**：直接使用当前会话内置模型与完整上下文，在每轮回复末尾预测最可能的后续提问，零额外模型调用开销。
- **极简无标题栏内联胶囊**：移除常驻顶部标题栏，把候选胶囊与尾随 `⚙` 入口直接融入主会话流；声明 `scrollable: false` 与 `prefersBorder: false`，动态换行或展开抽屉时无内部滚动条闪烁。
- **一键直发 + 原地微调**：
  - 点击任意候选胶囊，通过官方 MCP App `sendMessage` 直接发送到当前对话；
  - 点击胶囊右侧的 **「改」**（英文界面为 `Edit`），原地展开单行微调框，修改后按 `Enter` 发送（`Esc` 取消）。
- **双入口全局偏好设置（下一轮自然生效）**：
  - **界面点选**：点击胶囊行末尾的 `⚙` 展开紧凑设置抽屉，调整 **条数（`1 / 2 / 3 / 4`）**、**详细度（精简 / 适中 / 详细）**、**风格（默认 / 工程执行 / 深入追问 / 轻松口语）** 以及 **1 行自定义备注（最长 120 字）**，支持一键清空与恢复默认；点选预设立即保存并提示「已保存，下轮生效」。
  - **自然语言指令**：直接在对话里对 Agent 下指令（例如“把下一句预测改成 2 条、详细一点、工程执行风格”或“恢复默认预测设置”），模型会调用 `configure_next_prompts` 保存全局偏好。
- **Antigravity v2.43.0+ Auto 模式零弹窗**：`suggest_next_prompts` 声明只读非破坏性注解（`readOnlyHint: true`），在 v2.43.0+ 个人账号 Auto 模式下自动免审批放行。
- **中英文界面自动跟随**：根据宿主 `locale` 自动在简体中文与英文之间切换全部按钮、抽屉与状态提示，并在运行时实时响应语言与浅/深色主题切换。
- **升级自动保留个人偏好**：偏好持久化保存在官方插件数据目录 `${PLUGIN_DATA}/prefs.json`，运行本地安装脚本覆盖升级时自动将已有偏好同步回新版规则文件，配置不丢失。

---

## 快速安装

> **前置要求**：本机已安装 Antigravity 与 Node.js `>= 20`。仓库内已提交预构建好的 `dist/` 产物，**安装过程无需执行 `npm install` 或手动编译**。

### 方式一：发给 Antigravity 一句话自动安装（最推荐）

直接把下面这段话复制到 Antigravity 对话框里发送即可（macOS / Linux / Windows 通用）：

> 请帮我安装 Antigravity 插件 Next Prompt：https://github.com/el0808/next-prompt 。先阅读仓库里的 `docs/INSTALL_AGENT.md`，按其中步骤安装到我的本地全局插件目录，保留我现有的其他插件与偏好设置，安装完成后执行校验并给我管理链接。

### 方式二：使用 `agy` CLI 从 GitHub 一键安装

如果你已安装 Antigravity CLI（`agy`），在终端执行一条命令即可：

```bash
agy plugin install https://github.com/el0808/next-prompt
```

### 方式三：终端一键脚本安装或升级（无 `agy` CLI 时）

**macOS / Linux：**

```bash
TMP_DIR="$(mktemp -d)" \
  && git clone --depth 1 https://github.com/el0808/next-prompt.git "$TMP_DIR/next-prompt" \
  && node "$TMP_DIR/next-prompt/scripts/install-local.mjs" \
  && rm -rf "$TMP_DIR"
```

**Windows (PowerShell)：**

```powershell
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("next-prompt-" + [System.Guid]::NewGuid().ToString("N"))
git clone --depth 1 https://github.com/el0808/next-prompt.git $tmp
node "$tmp\scripts\install-local.mjs"
Remove-Item -Recurse -Force $tmp
```

> `scripts/install-local.mjs` 会清理旧版遗留文件、安装洁净 v1.2.0 产物，并自动保留与重应用 `${PLUGIN_DATA}/prefs.json` 中的已有偏好。也可以直接将仓库克隆到 `~/.gemini/config/plugins/next-prompt`（全局生效）或项目根目录的 `.agents/plugins/next-prompt`（仅当前项目生效）。

---

## 权限模式说明

| 模式 / 机制 | 行为与配置建议 |
| :--- | :--- |
| **Turbo** | 全自动执行，零弹窗。 |
| **Auto（Antigravity v2.43.0+ 个人账号）** | `suggest_next_prompts` 声明了只读非破坏性注解（`readOnlyHint: true`），每轮自动放行、零弹窗；主动口头改配置调用 `configure_next_prompts` 时如实声明为写入工具（`readOnlyHint: false`），权限边界清晰透明。 |
| **Request Review** | 无需切换到 Turbo，只需在 **Settings → Permissions → Tool permissions → MCP tools** 中添加一条 Allow 规则：`next-prompt_next-prompt-inline/suggest_next_prompts`，即可在常规对话中零弹窗使用。 |
| **Workspace Trust** | 安装在全局目录 `~/.gemini/config/plugins/next-prompt` 时跨所有项目直接生效；若选择项目级目录 `.agents/plugins/next-prompt`，需先信任该工作区后插件才会加载。 |

---

## 使用与偏好配置

1. 安装后**无需重启 Antigravity**，从下一轮对话开始自动生效。
2. 正常与 Agent 对话，每轮回答下方会自动出现紧凑的候选胶囊行：
   - **点击胶囊**：直接作为你的下一条消息发出；
   - **点击「改」/ `Edit`**：展开单行微调框，修改后按 `Enter` 发送（`Esc` 取消）；
   - **点击行尾 `⚙`**：展开内联设置抽屉，点选预设即时保存，或在备注栏输入自定义引导（回车或点击「保存」生效）；
   - 也可以随时输入 `/next-prompt` 手动触发，或直接口头让 Agent 调整偏好（调用 `configure_next_prompts`）。
3. **偏好选项一览**：

| 偏好项 | 可选值 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| **条数（`count`）** | `1` / `2` / `3` / `4` | `3` | 展示的候选条数；服务端展示前按此严格裁剪 |
| **详细度（`detail`）** | 精简（`brief`）/ 适中（`balanced`）/ 详细（`detailed`） | 适中（`balanced`） | 精简 6–18 字、适中 15–45 字、详细 45–120 字（硬上限 200 字符） |
| **风格（`style`）** | 默认（`default`）/ 工程执行（`engineering`）/ 深入追问（`exploratory`）/ 轻松口语（`casual`） | 默认（`default`） | 控制建议方向与语气 |
| **自定义备注（`customNote`）** | 最长 120 字符单行文本 | 空 | 自动剥离换行与 Markdown 标题符，安全注入规则区块 |

4. **随时开关或卸载**：在 Antigravity 左侧栏打开 **Customizations → Installed → Next Prompt** 即可一键停用或卸载；临时不想看到时，直接在对话里说「暂停下一句建议」即可。

> **进阶定制**：偏好数据默认保存在 `~/.gemini/antigravity/plugin_data/next-prompt/prefs.json`（即 `${PLUGIN_DATA}/prefs.json`）并自动同步到插件 `rules/AGENTS.md` 的受控标记区块；如需调整硬上限或 UI 样式，可编辑 `src/prompts.mjs`（默认 `MAX_PROMPTS = 4`、`MAX_PROMPT_LENGTH = 200`）与 `src/ui/inline.html`，再运行 `npm run install-local`（开发时也可设置 `NEXT_PROMPT_APP_HTML` 指向本地 HTML 热调试）。

---

## 本地开发与测试

```bash
git clone https://github.com/el0808/next-prompt.git
cd next-prompt
npm install
npm run build
npm test
npm run install-local
```

测试套件包含（共 21 项测试，已在 GitHub Actions CI 自动运行）：
- `test/mcp-protocol.test.mjs`：对打包后的 `dist/mcp-server.mjs` 进行真实 stdio JSON-RPC 端到端协议测试（含 4 个工具、只读/写入注解、`scrollable: false`、偏好落盘、规则同步、只读目录降级与重置）；
- `test/inline-ui.test.mjs`：静态语法校验 + 真实无头 Chrome 在严格 CSP（`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`）下的端到端测试（无标题栏布局、中英文动态切换、设置抽屉实时拉取与保存、点击/编辑直发、能力门控与取消态）；
- `test/install-local.test.mjs`：隔离临时目录测试本地安装脚本的旧文件清理与跨版本偏好保留。

---

## 项目结构

```text
next-prompt/
├── .github/workflows/ci.yml  # GitHub Actions 自动化构建与全量测试 CI
├── plugin.json               # Antigravity 插件清单
├── mcp_config.json           # MCP App 服务端启动配置（传入 PLUGIN_DATA / PLUGIN_ROOT）
├── assets/logo.svg           # 插件图标
├── rules/AGENTS.md           # 常驻预测规则（含自动同步的 Active Preferences 区块）
├── skills/next-prompt/       # /next-prompt 斜杠命令与偏好配置技能
├── docs/
│   ├── INSTALL_AGENT.md      # 面向 Antigravity Agent 的自动安装指南
│   ├── specs/                # 版本规格需求文档（v1.2.0）
│   └── images/               # 浅色 / 深色 2x 实渲染预览图
├── src/
│   ├── prompts.mjs           # 共享版本常量、偏好模型与提示词清洗逻辑
│   ├── preferences-store.mjs # prefs.json 原子持久化与规则区块同步器
│   ├── mcp-server.mjs        # MCP App 服务端（4 工具 + ui:// 无滚动内联资源）
│   └── ui/
│       ├── inline.html       # 极简内联胶囊与折叠设置抽屉模板
│       └── inline.js         # MCP Apps SDK 客户端交互与中英文 i18n 逻辑
├── dist/                     # 预构建独立产物（供零依赖直接安装）
├── scripts/
│   ├── build.mjs             # esbuild 单文件打包与构建期语法校验
│   └── install-local.mjs     # 洁净安装脚本（清理旧残留并自动保留 prefs.json）
└── test/
    ├── mcp-protocol.test.mjs # 打包服务端 stdio JSON-RPC 协议测试
    ├── inline-ui.test.mjs    # 严格 CSP 无头 Chrome 端到端界面测试
    └── install-local.test.mjs# 本地安装与升级保配置测试
```

## License

[MIT](LICENSE)
