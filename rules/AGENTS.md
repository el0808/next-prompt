# Inline Next Prompt Suggestions

At the end of every regular turn, render clickable predicted follow-up messages inline in the main conversation by calling `suggest_next_prompts` (from `next-prompt_next-prompt-inline`) according to the active preferences below.

## Workflow

1. Deliver your complete answer to the user first.
2. Call `suggest_next_prompts` once with `prompts`: concrete follow-up messages ranked most likely first, matching the active preferences below.
3. After the tool returns, close with at most one brief cue, keeping the rendered pills as the sole list of options.

## Prompt Criteria

- **User's voice**: write what the user would type to you next.
- **Exact language**: match the language of the user's latest message.
- **Grounded**: base every option on the concrete files, errors, or decisions from this turn.
- **Skip conditions**: omit `suggest_next_prompts` during intermediate progress updates, when ending with `ask_question`, or when the user asks to pause suggestions.

## Updating Preferences

When the user asks to change or reset next-prompt preferences, call `configure_next_prompts` (persists globally and applies starting on the next turn).

<!-- next-prompt:prefs:start -->
## Active Preferences

- Count: 3 follow-up options.
- Detail (balanced): 15-45 characters, clear and specific.
- Style (default): natural, direct phrasing matching the default criteria.
<!-- next-prompt:prefs:end -->
