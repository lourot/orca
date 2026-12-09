# Sidebar activity filter

The bell above the workspace list filters the normal sidebar to workspaces with
working or monitoring agents, agents needing input, or unread completed turns.
It keeps the usual project groups, workspace rows, ordering and inline agents.
The text, tag, palette and workspace filters still apply.

Opening a matching workspace keeps its row visible while selected, even after
reading clears its last unread completion. Switching away removes that exemption.
Quiet agents inside a matching workspace keep their normal inline presentation.

Activity filtering starts with matching groups expanded. Expansion changes made
while filtering are temporary; turning the bell off restores saved expansion.
The filter itself is temporary and starts off in a new window. It affects neither
notifications nor the workspace board.

The bell badge retains its existing agent counts: needs-input agents take priority
over working agents. It is not a count of the filtered workspace rows.

## Reveal all agents

The button between the bell and Workspace options opens projects, workspace
branches and agent lists containing agents in any state, including sleeping agents.
It highlights when agents are hidden by filters, collapsed rows or display settings.

Clicking clears sidebar filters, enables inline agent rows and switches compact
workspace cards to detailed cards when needed. It preserves the agent-row style
and expansion choices for unrelated projects. Repeated clicks only expand; they
never collapse rows, activate workspaces, wake agents or mark messages read.
Archived workspaces remain archived. The action is available in project grouping.

## Implementation

Membership reuses Activity's event builder for live-state freshness, execution-host
ownership and read receipts. Sidebar quick filters run before lineage ancestors
are included, keeping the path to a matching child visible. The renderer applies
the same activity predicate to window-derived lists and main-owned feed lists;
the preference is never persisted or sent to remote hosts.

Normal workspace activation preserves activity filtering. Explicit reveal actions
can lift it through the existing reveal flow when it hides their target. Keyboard
shortcuts use the rendered filtered row order.
