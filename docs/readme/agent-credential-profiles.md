# Agent credential profiles

Orca can hand agents a different credential per project, for example a token for a
local MCP gateway that each agent reads from an environment variable. The feature is
off until variables are configured under **Settings → Agents → Agent credentials**.

## Model

- **Managed variables** are names such as `GATEWAY_CLAUDE_KEY`, each tied to one agent.
  Shell essentials and names Orca sets itself (`ORCA_*`, `XDG_*`, `GIT_*`, `OPENCODE_*`,
  `CODEX_HOME`, `CLAUDE_CONFIG_DIR` and similar) are refused.
- **Profiles** hold one write-only value per variable. Orca never shows a stored value
  again; the UI only reports whether one is set.
- **Each local git project** is bound to one profile, or none, in its project settings.
  Worktrees use their project's binding. Workspace tags never grant access.

## What a launch gets

Every terminal and structured chat first loses every managed variable, including values
inherited from Orca's own environment or the login shell. A launch then gets its
profile's values only when all of these hold:

- it runs on this machine (not SSH, WSL or a paired runtime);
- its workspace is a worktree of a bound git project (not a folder workspace or a
  floating terminal);
- both credential files are readable and the bindings carry this machine's signature.

Anything else is closed: nothing is set. Child processes inherit the same values.

OpenCode's clients share one background server, which keeps the scope of whichever
client started it. A variable tied to `opencode` or `opencode2` is therefore set only on
Orca's own launch of that agent as a single plain `opencode --standalone …` command, and
Orca forces `--standalone` on its OpenCode launches while such a variable exists. Plain
terminals and chats never get it. Don't point OpenCode's configuration at another agent's
variable: those are set in every terminal of a bound project.

## Storage and restore

- `agent-credentials.v1.bin` in the user data folder holds the values and a signing key,
  encrypted with the OS keychain (Electron `safeStorage`). Without protected storage,
  including Linux's `basic_text` backend, nothing is stored and every launch is closed.
- `agent-credential-bindings.json` holds variables, profile names and project bindings in
  plain JSON, signed with that key. The encrypted file also records a hash of the last
  written bindings, so an older signed copy put back in place is not trusted either.
- An edited, replayed or restored bindings file is unsigned: launches stay closed. The
  settings list every variable and project binding it holds; **Approve all** signs exactly
  that listed content and refuses if the file changed meanwhile. An encrypted file from
  another machine cannot be read; **Reset stored credentials** discards it so values can
  be entered again.
- Editing stays disabled until the status is ready. After a restore, in this order: reset
  unreadable stored credentials, review and approve the restored bindings, then enter the
  values.

Editing happens only in the desktop window, because agents can call runtime RPC, CLI
and mobile routes. The `orca` CLI has two narrow commands:

- `orca agent-credentials show` lists variables, profiles, which values are set and the
  project bindings. It never shows a value.
- `orca agent-credentials bind --repo <selector> --credential-profile <id|name|none>`
  asks the owner to change one project's binding. Orca shows a sheet on the main window and, on a Mac
  with Touch ID enrolled, then asks for Touch ID; the binding changes only after both.
  The command waits for the answer: Cancel, a failed Touch ID or five minutes without an
  answer change nothing. A hidden or minimized window, or a host without one, answers
  unavailable at once. Only the local CLI may ask, one request at a time per host; the
  bindings must already be signed (Approve all stays in Settings).

On Linux, Windows and Macs without Touch ID the sheet is the only step, so an agent that
can drive the desktop could click it.

## Changes and reuse

Changes apply to agent sessions started afterwards. Running sessions keep the
environment they started with. An automation that reuses its terminal session does so
only when the session started under the current profile and values; otherwise it starts
a new one beside it. Chat sessions an automation reuses keep the scope they started with.

## Limits

- Agents run as the same OS user. An agent can open a terminal in another project
  through the `orca` CLI and get that project's scope. Orca selects credentials; it is
  not a sandbox.
- An `export` in the user's shell startup files overrides Orca's value in terminals.
- After Orca's private OpenCode exits, its terminal's shell still holds the OpenCode
  variable, so a resume command such as `opencode -s <id>` typed there keeps the project's
  scope. Without `--standalone` it would start the shared server with that variable. A
  shell function that adds `--standalone` to typed `opencode` commands (except subcommands
  such as `session` or `service`) closes this; `command opencode` still bypasses it.
- Revoking a token at its issuer takes effect immediately; Orca cannot recall a value a
  running session already holds.
