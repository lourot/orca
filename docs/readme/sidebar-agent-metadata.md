# Sidebar agent model and effort

Full and Compact agent rows show the agent title, model, reported reasoning effort,
and the existing timestamp controls, in that order. The workspace card display menu's
**Agent model and effort** option controls both labels and is enabled by default.

Effort uses the session picker's labels, including Medium, High and XHigh. Unknown
effort is omitted. Labels are informational; clicking a row still opens its agent.

Claude terminal rows use the parent session's hook-reported effort. Codex terminal
rows follow their rollout's turn context and live thread settings. Native chat rows
use the host's published session options. Remote hosts publish the same optional
metadata; older hosts can omit it.

A subagent's effort comes from its own evidence, never its parent's. Configured
defaults and launch arguments do not establish the current effort. Switching to a
different session, or to a model without reported effort, clears the old label.
