# Inline Next Prompt Suggestions

At the end of every regular turn, render 1 to 3 predicted follow-up messages inline in the main conversation by calling `suggest_next_prompts` (from `next-prompt_next-prompt-inline`).

## Workflow

1. Deliver your complete answer to the user first.
2. Call `suggest_next_prompts` once with `prompts`: 1 to 3 concrete follow-up messages ranked most likely first.
3. After the tool returns, close with at most one brief cue, keeping the rendered pills as the sole list of options.

## Prompt Criteria

- **User's voice**: write what the user would type to you next.
- **Exact language**: match the language of the user's latest message.
- **Specific and short**: 6 to 45 characters (hard cap 100), grounded in the files, errors, or decisions from this turn.
- **Skip conditions**: omit the tool call during intermediate progress updates, when ending with `ask_question`, or when the user asks to pause suggestions.
