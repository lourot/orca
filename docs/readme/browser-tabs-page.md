# Browser page

The Browser entry in the sidebar, under Messages, opens a page with every open
browser tab across all workspaces, most recently used first, and the local files
recently opened in Orca's browser, grouped by day. One search box filters both.

- Clicking an open tab switches to its workspace and tab. Its X closes the tab.
  Each tab names its project and workspace. Tabs sharing a title fold into one
  row, across workspaces; see below.
- A local file is a `file:` page from browser history or a workspace HTML
  document shown in a preview. A file that is open in a tab says "Open"; clicking it
  jumps to that tab. Otherwise a workspace document reopens in its own workspace,
  and a `file:` page, which records no workspace, in the local workspace whose
  folder holds it (the deepest one), or the current workspace when none does.
- A local file shows its project (in its sidebar color), workspace and path
  inside that workspace when one holds it. Files sharing a title on the same
  day fold into one row.
- A folded row shows and opens the most recent of its tabs or files; its
  chevron lists the others.
- Rows carry their displayed workspace's color strip, like sidebar cards. A
  folded row uses its most recent item's color; expanded items keep their own.
  Untagged workspaces and recent files outside every workspace have no strip.
- The X on a local file removes it from history, as in the history dialog (Cmd+Y).

Browser history keeps the 1000 most recent web pages and, separately, the 400
most recent `file:` pages, so browsing the web does not push local files out.
Workspace documents keep their own list of 100.

Hide the entry from its context menu; Settings > Appearance > Show Browser
Button brings it back.
