---
name: next-prompt
description: Render 1 to 3 clickable follow-up prompt options inline in the main conversation using the active model with zero API keys. Use when the user invokes /next-prompt or asks for inline next-prompt suggestions.
---

# Next Prompt

Render compact clickable follow-up pills inline inside the main conversation via the `suggest_next_prompts` MCP App tool (`next-prompt_next-prompt-inline`).

## Steps

1. Complete the user's request in your main response.
2. Call `suggest_next_prompts` once with `prompts`: 1 to 3 concise follow-up messages in the user's voice and language, ranked most likely first.
3. Close with at most one short cue after the tool returns. Clicking a pill sends it directly to the active conversation; clicking `改` opens a one-line inline editor (`Enter` to send, `Escape` to cancel).
