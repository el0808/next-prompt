---
name: next-prompt
description: Invoke on /next-prompt to render inline follow-up pills or configure global next-prompt preferences.
---

# Next Prompt

This plugin exposes two model tools on `next-prompt_next-prompt-inline` (consult their MCP tool schemas for exact parameter bounds and enum values):

1. **Render inline pills**: Follow the workflow and active preferences in `rules/AGENTS.md` to call `suggest_next_prompts` after completing your main response.
2. **Update global preferences**: When the user asks to change or reset count, detail, style, or custom guidance, call `configure_next_prompts`, confirm the saved values concisely, and note they apply starting on the next turn.
