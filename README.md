<div align="center">
  <img src="assets/logo.svg" width="72" height="72" alt="Next Prompt Logo" />
  <h1>Next Prompt</h1>
  <p><strong>Antigravity 官方规范内联下一句预测插件</strong></p>
  <p>零 API Key | 100% 复用当前对话模型 | 直接在主会话渲染可点击候选胶囊 | macOS / Linux / Windows</p>
  <p><strong>简体中文</strong> | <a href="README_EN.md">English</a></p>
</div>

---

## 效果预览

<table>
  <tr>
    <th width="50%">浅色主题（一键直发候选胶囊）</th>
    <th width="50%">深色主题（点击「改」原地微调发送）</th>
  </tr>
  <tr>
    <td>
      <img src="docs/images/preview-light.png" alt="浅色主题内联候选预览" width="100%" />
    </td>
    <td>
      <img src="docs/images/preview-dark.png" alt="深色主题原地微调预览" width="100%" />
    </td>
  </tr>
</table>

> 以上预览图由仓库内置 `dist/inline.html` 实渲染生成；如需替换成完整客户端实拍截图，直接覆盖 `docs/images/preview-light.png` 与 `docs/images/preview-dark.png` 即可。

---

## 这是什么？

**Next Prompt** 是一个完全基于 Antigravity 官方插件规范（`Rule` + `Skill` + `Inline MCP App`）构建的轻量插件：

- **无需任何第三方 API Key**：不调用外部接口，直接使用当前对话的内置模型与完整上下文，在每轮回答末尾生成 1–3 条最可能的下一句话。
- **直接呈现在主会话中（无侧边面板）**：在每次回复下方渲染一行紧凑的可点击候选胶囊，不打断阅读流。
- **一键直发 + 原地微调**：
  - 点击任意选项胶囊，直接通过官方 MCP App `sendMessage` 发送到当前对话；
  - 点击胶囊右侧的 **「改」**，原地展开单行微调框，修改几个字后按 `Enter` 发送（`Esc` 取消）。
- **原生主题与严格 CSP 适配**：自动跟随 Antigravity 浅色 / 深色主题变量与自动高度缩放，无外部 CDN 依赖，不修改客户端本体文件。

---

## 快速安装

> **前置要求**：本机已安装 Antigravity 与 Node.js `>= 20`。仓库内已包含预构建好的 `dist/` 产物，**安装过程无需执行 `npm install` 或手动编译**。

### 方式一：发给 Antigravity 一句话自动安装（最推荐）

直接把下面这段话复制到 Antigravity 对话框里发送即可（macOS / Linux / Windows 通用）：

> 请帮我安装 Antigravity 插件 Next Prompt：https://github.com/el0808/next-prompt 。先阅读仓库里的 `docs/INSTALL_AGENT.md`，按其中步骤安装到我的本地全局插件目录，保留我现有的其他插件与设置，安装完成后执行校验并给我管理链接。

### 方式二：使用 `agy` CLI 从 GitHub 一键安装

如果你已安装 Antigravity CLI（`agy`），在终端执行一条命令即可：

```bash
agy plugin install https://github.com/el0808/next-prompt
```

### 方式三：终端一键脚本安装（无 `agy` CLI 时）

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

> 也可以直接把仓库克隆到 `~/.gemini/config/plugins/next-prompt`（全局生效）或项目根目录的 `.agents/plugins/next-prompt`（仅当前项目生效）。

---

## 使用方法

1. 安装后**无需重启 Antigravity**，从下一轮对话开始自动生效。
2. 正常与 Agent 对话，每轮回答末尾会自动在主会话下方弹出 1–3 个可点击的候选胶囊：
   - **左键点击选项**：直接作为你的下一条消息发出；
   - **点击右侧「改」**：展开单行输入框微调后按 `Enter` 发送；
   - 也可以随时输入 `/next-prompt` 手动触发一轮预测。
3. **随时开关或卸载**：在 Antigravity 左侧栏打开 **Customizations → Installed → Next Prompt** 即可一键停用或卸载；临时不想看到时，直接在对话里说「暂停下一句建议」即可。

---

## 自定义参数

| 调整目标 | 修改位置 | 说明 |
| :--- | :--- | :--- |
| **预测条数、字数、语气风格** | `~/.gemini/config/plugins/next-prompt/rules/AGENTS.md` | 直接编辑提示词规则（例如改成固定 2 条、只出 1 条、更口语或更偏代码指令），下一轮即生效 |
| **硬上限（最大条数 / 单条字数）** | `src/prompts.mjs` | 默认 `MAX_PROMPTS = 4`、`MAX_PROMPT_LENGTH = 140`，改完运行 `npm run install-local` |
| **外观与样式** | `src/ui/inline.html` | 可调整胶囊圆角、间距或改为纵向列表；开发时可设置环境变量 `NEXT_PROMPT_APP_HTML` 指向本地 HTML 热调试 |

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

测试套件包含：
- `test/mcp-protocol.test.mjs`：对打包后的 `dist/mcp-server.mjs` 进行真实 stdio JSON-RPC 端到端协议测试；
- `test/inline-ui.test.mjs`：静态语法校验 + 真实无头 Chrome 在严格 CSP（`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`）下的完整 MCP App 握手、主题切换、点击直发、编辑发送、能力门控与取消态测试。

---

## 项目结构

```text
next-prompt/
├── plugin.json               # Antigravity 插件清单
├── mcp_config.json           # MCP App 服务端启动配置（跨平台 node）
├── assets/logo.svg           # 插件图标
├── rules/AGENTS.md           # 常驻预测规则
├── skills/next-prompt/       # /next-prompt 斜杠命令技能
├── docs/
│   ├── INSTALL_AGENT.md      # 面向 Antigravity Agent 的自动安装指南
│   └── images/               # 浅色 / 深色效果预览图
├── src/
│   ├── prompts.mjs           # 共享提示词清洗与去重逻辑
│   ├── mcp-server.mjs        # MCP App 服务端（suggest_next_prompts + ui:// 资源）
│   └── ui/
│       ├── inline.html       # 内联胶囊样式与模板
│       └── inline.js         # MCP Apps SDK 客户端交互逻辑
├── dist/                     # 预构建独立产物（供零依赖直接安装）
├── scripts/
│   ├── build.mjs             # esbuild 单文件打包与语法校验脚本
│   └── install-local.mjs     # 洁净安装脚本（自动清理旧版残留）
└── test/                     # 协议测试与无头 Chrome 端到端测试
```

## License

[MIT](LICENSE)
