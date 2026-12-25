# Useful Commands

- Run this gate with local port permission; restricted sandboxes can turn network suites into a long series of `listen EPERM` failures. Clear `ELECTRON_RENDERER_URL` and `NODE_ENV_ELECTRON_VITE` for the run. Rerun affected files with port permission before classifying sandbox failures as product regressions.
- **Typecheck**: `pnpm tc` (or `tc:node` / `tc:cli` / `tc:web`)
- **Test**: `pnpm test [path/to/file.test.ts] --maxWorkers=2`; incremental: `pnpm test:changed [path] --maxWorkers=2` ([details](.github/CONTRIBUTING.md#targeting-local-tests)). Separate rendered UI E2E checks need explicit, reproducible viewport/state.
- **Lint/format**: Basic: `pnpm exec oxlint <files>`; full lint gate: `pnpm lint`; formatting: `pnpm exec oxfmt --check <files>` (fix: `--write`). Applicable gates include `pnpm check:code-quality:changed <base>` and `pnpm check:flaky-test-pattern-ratchet`.
- **Design system**: `pnpm run lint:design-system` for the full renderer report (not a gate); the changed-lines gate above is what CI enforces
- **New user-facing strings**: add the English text to `src/renderer/src/i18n/locales/en.json`, then regenerate the derived catalogs with `pnpm run sync:localization-catalog` and `pnpm run sync:localization-runtime-catalog` — the `verify:localization-*` gates inside `pnpm lint` fail otherwise. Leave the other locales alone; they fall back to the inline English default.
- `pnpm format` runs `oxfmt` over the whole repo, markdown included, and it mangles nested lists and fenced blocks. Format the files you changed instead: `npx oxfmt --write <paths>`.

# Never steal focus

- Run tests and agent-launched apps with `ORCA_BACKGROUND_LAUNCH=1`. Never show, focus or activate windows on the user's desktop; use CDP screenshots of hidden renderers.

# Checks

- Gate: `pnpm check:changed` runs format, lint, typecheck and the tests your change affects. Run it once when done. Never `--no-verify`.
- **While iterating**: run only what you touched: `pnpm test <file.test.ts> --maxWorkers=2`, `pnpm tc:node|tc:web|tc:cli`, `pnpm exec oxlint <files>`, `pnpm exec oxfmt --write <files>`. Transitive tests and the full suite are CI's job ([details](.github/CONTRIBUTING.md#targeting-local-tests)).

# Repo Rules

- **Tests are the exception.** Prove a change by running it (app via CDP screenshot, CLI, script), not by committing a test. Commit one only for logic where a silent regression is costly: parsers/codecs/round-trips, security boundaries (escaping, path traversal, auth, crypto), persistence/migrations/data loss, concurrency or state-machine invariants, cross-platform paths. It must call real code with minimal mocks, hardcode its expectations, and fail if the fix is reverted; prefer one invariant over many examples. Never test UI behavior ("button does X"), wiring/IPC glue, mock calls, copy, constants, or timing. Critical user flows belong in the golden E2E journeys (`tests/e2e/golden-journeys`), not unit tests. Delete low-value tests you touch instead of updating them. Perf contracts: `*.performance.test.*` only ([rules](./docs/agents-md-refs/test-antipatterns.md#perf-contracts)); more in [anti-patterns](./docs/agents-md-refs/test-antipatterns.md).

# Design System

Open Create From on Name for each new worktree. Keep the shared sidebar attachment picker on Smart.

Use `openAppHttpLink` with the click event for [Backlog task](docs/readme/backlog-tasks.md) web links. Keep related tasks in place.

On Android, use `edgeToEdgeKeyboardInset` when the keyboard replaces bottom safe-area padding.
Keep the raw keyboard height where that padding remains, including terminal Live input.

Project-grouped sidebar trees prefer explicit Orca parents, then followed local base branches, then inferred same-project Orca lineage. Render children as separate cards with 32 px indentation and solid guides starting below the parent activity indicator. Keep trunks and middle ticks straight; only the last child's elbow curves. Keep display parents separate from persisted relationships and destructive actions; see [workspace tree](docs/readme/sidebar-workspace-tree.md).

Sidebar workspace cards keep a barely visible gray idle background and faint border, with the stronger existing hover and selection highlights.

Sidebar title edits pass a cleared name as an empty string to restore automatic naming, just like Workspace Details.

Keep the workspace sidebar divider in its own strip inside the saved sidebar width. Do not overlap the native list scrollbar or extend the divider into the terminal, even with zero terminal padding.

Mobile Project grouping uses the desktop's host-qualified display parents when available. Keep these out of persisted lineage and mutations.

Mobile workflow dots use the shared sidebar palette, separate from board lane colors and agent activity. Preserve custom overrides and the hollow idle state.

Mobile tag chips follow the shared Tags card property. Git dots reuse local desktop sidebar sweeps, matching worktree owner and instance before project rollup. Only ahead counts light the phone's cyan dot. Keep the colored target and its counts together on mobile, including behind-only comparisons. Use the same-repo parent branch for yellow and the main worktree's upstream for cyan.

Keep the desktop tab strip and status bar tints in sync. Set the strip background and `--tab-active-base` only for tagged workspaces. See [color mixing](docs/styleguide/color.md#color-mixing).

Mobile workspace colors come from the owner-qualified catalog and sidebar feed. Keep color filters local to the phone, confirm writes against fresh owner data and restrict mobile folder edits to the color-only method.

The sidebar bell filters the normal workspace tree. Preserve host-qualified activity membership,
selected-result retention and temporary expansion; see [activity filtering](docs/readme/sidebar-activity-filter.md).

The sidebar Reveal all agents action clears filters and opens agent-bearing paths in saved collapse state. Include sleeping agents, keep host ownership, and preserve unrelated expansion choices; see [activity filtering](docs/readme/sidebar-activity-filter.md).

When changing Browse folder imports, preserve the host-qualified default-base review before completion; see [project base selection](docs/readme/project-base-selection.md).

The worktree reintegration action targets the local branch used for the sidebar's ahead/behind counts. Preserve the checked-out target validation and child rebase rollback. See [worktree base behavior](docs/readme/worktree-base-retarget.md).

Sidebar base divergence has its own indented metadata line with a corner arrow. Keep the counts visible when the base branch name truncates, and avoid an empty metadata row above it.

The remote ahead/behind line sits below it with a cloud icon, compares with the last-fetched tracking ref and never fetches; any worktree ahead or behind gives its project header a blue dot (no workspace dot). Keep host scoping and the newer-store-status rule; see [remote divergence](docs/readme/sidebar-remote-divergence.md).

The sidebar's palette toggle qualifies repository projects (or folder-workspace groups) from unarchived workspace color tags before other filters. Keep host copies independent, retain uncolored siblings, and apply this transient scope to navigation/reveal without muting notifications or filtering the board.

Annotation and review-note pickers keep attached agents selectable when `done` or `working` status expires. Preserve the host's guarded checks before paste and Enter; picker eligibility alone does not prove delivery.
When sending notes to a new agent, let the in-flight hold remove them on confirmed delivery or recipient ownership. A terminal fallback paste with unconfirmed delivery releases the hold and keeps the notes.
General-note drafts capture their host copy when opened. Preserve that owner through edits, queued saves, rollback and delivery cleanup; file notes and general notes keep separate save queues.

The Messages sidebar icon highlights unseen log entries under 72 hours old.
Only successful page loads acknowledge returned entries; metadata polling never
acknowledges them. See [Messages behavior](docs/readme/messages.md).

The Browser sidebar page (under Messages) lists open browser tabs across workspaces and recent local files from both `file:` browser history and workspace-document history. Browser history caps `file:` pages separately from web pages in `normalizeBrowserHistoryEntries`; keep both caps there. See [Browser page](docs/readme/browser-tabs-page.md).

Browser rows use their displayed workspace's color strip; folded parents use the newest item and expanded children keep their own. Resolve tab workspace colors by execution host as well as workspace ID.

Mobile browser selection requires the live stream's textSelection capability. Clear the range on URL or loading changes while retaining that capability for the same stream. Android WebView's contextmenu and the fallback timer must consume a pending hold only once. Keep measurement page-scoped, clipboard writes on the phone and long-press right-click on older hosts. See [mobile gestures](docs/site/content/docs/mobile.mdx#browser-view-on-mobile).

The idle browser toolbar button starts Annotate. Show its configured shortcut when available and keep Grab and Draw in the right-click menu.

Browser visual zoom magnifies the persistent native webview without reflowing or reparenting it. Keep it separate from saved page zoom, fence viewport reports to the current document, and preserve reset and annotation geometry; see [visual zoom](docs/site/content/docs/browser/overview.mdx#visual-zoom).

When changing Codex status bar chips, preserve reported zero balances and reserve approximation markers for local estimates. See [usage tracking](docs/site/content/docs/agents/usage-tracking.mdx).

Saved provider account names are presentation-only and owned by the account's host. Keep the selected default separate from the current Claude profile login; see [Claude account switching](docs/site/content/docs/agents/claude-code.mdx#account-hot-swap).

Sidebar agent rows show reported effort between model and timestamp under the existing model visibility setting. Preserve session and child ownership; see [agent metadata](docs/readme/sidebar-agent-metadata.md).

Use accepted status transitions for rolling agent titles. Previous and current root store states share live pane rows, so comparing them misses completed turns.

OpenCode monthly cost bars follow Detailed/Compact and used/remaining preferences. Preserve genuine zero, omit unavailable bars, and keep the estimate distinct from provider-reported limits. See [usage tracking](docs/site/content/docs/agents/usage-tracking.mdx).

Daily agent activity follows the lifetime stats host. Keep imported transcript estimates outside measured dates and distinguish missing historical values from measured zero. Both histograms show host-calendar date and weekday tooltips over full day columns, with dashed Monday boundaries; the accessible values table also includes weekdays. See [usage tracking](docs/site/content/docs/agents/usage-tracking.mdx).

Daily intensity squares expose their calendar date, exact token total and contributing provider counts/shares on hover or keyboard focus. Preserve zero-token dates and the existing aggregate totals; see [usage tracking](docs/site/content/docs/agents/usage-tracking.mdx).

Automation run-ahead buttons use the cooldown window before `nextRunAt` and `lastDispatchedAt`, never `lastRunAt` (skips update it). Reuse the owner-qualified Run Now action; see [run-ahead behavior](docs/readme/automation-run-ahead.md).

Automation list session shortcuts use the newest accessible retained session and its captured owner, independently of row selection. Keep workspace-only fallbacks out of shortcut eligibility; see [View run](docs/readme/automation-view-run.md).

Automation model and effort defaults are per agent and per host. Apply them only to fresh sessions whose job picks neither model nor effort, and keep them out of interactive launches, reused sessions and the job record.

Automation list Next run sorting is soonest-first across Orca and external rows. Keep paused and unscheduled rows last and use host-qualified row keys to break ties.

Automation scheduler ticks coalesce to the newest pending observation. Preserve its timestamp, stop-generation fence and independent dispatch lanes; see the missed-run behavior in `docs/site/content/docs/cli/automations.mdx`.

Automation project expansion consumes a pending start only after a dispatched write is acknowledged. Older dispatching acknowledgements must leave a newer pending start intact.

When changing automation duplication, read [duplication behavior](docs/readme/automation-duplication.md).
Keep the owner-qualified create path, saved schedule/timezone and enabled state;
never copy run history or reuse the source's creation key.

Desktop custom-cron descriptions use cRonstrue 3.38.0, exactly pinned, only after Orca validates the rule. Expand weekday fields containing Sunday `7` with Orca's parser before passing them to cRonstrue; replacing range endpoints directly can change their meaning. Preserve the dialect guards and raw-expression fallback; recheck advisories and verify npm signatures/provenance before upgrading it. CLI formatters remain independent.

The Workspace Board's fixed Sleeping lane is display-only. Reuse the sleep predicate, preserve saved status, and disable drag sources and drop targets for sleeping cards. Keep it separate from persisted/customizable workspace statuses.

Size the board sheet from every rendered lane, including Sleeping, using the saved column width and the shared lane gap. Cap it at the viewport so small windows can still scroll.

Editor Insert Snippet re-reads the user-named snippet files on every open. Monaco inserts through its own snippet controller; rich Markdown inserts the resolved text as Markdown. Keep the picker's requesting editor as the owner of focus and insertion; see [snippets](docs/site/content/docs/editing/monaco.mdx#snippets).

All UI work — layout, color, typography, spacing, component selection, UX behavior — must follow [`docs/STYLEGUIDE.md`](./docs/STYLEGUIDE.md). Use the tokens defined in `src/renderer/src/assets/main.css` (the canonical source) and the shadcn primitives in `src/renderer/src/components/ui/`. Don't invent new color values, font sizes, or shadow tiers when a documented one already covers the role.

Keep the [titlebar app name](docs/development.md#titlebar-app-name) a profile-level display setting, separate from app identity and updater behavior. Its contribution-date suffix is optional build metadata; omit it when Git history is unavailable.

# Electron UI Validation

- Always run tests and agent-launched apps in the background with `ORCA_BACKGROUND_LAUNCH=1`.
- Never steal monitor focus or reveal test windows: no `show()`, `showInactive()`, `bringToFront()`, `app.focus()`, or OS activation. Use CDP screenshots of hidden renderers.
- Keep native-focus and visible-window tests paused on the user's desktop; run them on an isolated display or CI.
- Rebuild modified launch-policy code before running an app (stale build wrappers are not safe).
- Use the `$electron` skill and Playwright CDP for rendered Orca UI checks. Do not use computer-use for Orca UI validation.
- Rendered UI E2E checks need an explicit, reproducible viewport and state.
- Screenshot presentational components without Electron: `pnpm fixtures:shot <id>` ([fixtures](docs/agents-md-refs/component-fixtures.md)).
- Screenshots/GIFs: dev build with seeded data, fixtures or mockups only; never real data.

# Code Style

## Avoid Comments

- Only use when code does not describe
- BE CONCISE. 1 LINE if possible (why not how)

# First Class Citizens

Every change must consider these areas:

1. Cross-Platform Support (mac/linux/windows)
   - Guard platform-specific behavior at runtime; use platform-aware shortcuts, paths, and existing process wrappers. Before changing platform-specific code, processes, shells, shortcuts, paths, or native modules, read [`docs/agents-md-refs/cross-platform-support.md`](./docs/agents-md-refs/cross-platform-support.md).
2. Remote hosts
   - Features should work locally and on remote hosts
3. Mobile
4. Folder Workspaces
   - Don't assume every workspace is a git worktree.

# Footguns

## Git / GitHub

If changing code around `git`, `gh`, source-control, or review behavior read [`docs/agents-md-refs/git-workflow.md`](./docs/agents-md-refs/git-workflow.md).

# Required Runtime Activation Handoff

**This handoff is owed on EVERY turn that leaves the user with a change to try, not only on the turn that edits code.** That includes a turn whose only action was `git commit`, a fast-forward, or a rebase: the user can now run the change, so they must be told how. Missing it on a follow-up turn is the normal failure — the commit turn reads as "just git", and the section gets dropped (2026-11-21: given after the edit, forgotten after the commit).

Before ending any turn, answer this from `git diff --name-only HEAD~1` (or `git status` for uncommitted work), not from memory:

- Did this turn, or the work it completes, change anything under `src/`? If yes, the **Runtime activation** section is mandatory. If the user committed on a turn where the code already existed, say so in one line and still name the activation step.
- Only a turn that changed nothing runnable — pure prose, board reads, planning, questions — may skip it. Say "no runtime activation: nothing runnable changed" rather than staying silent.

After any product-source change, the final response must include a short **Runtime activation** section. Classify the changed paths and state exactly what the user must do next:

| Changed paths                        | Required activation handoff                                                                                                                                                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/renderer/**` only               | Vite HMR picks it up; no restart — unless the change only takes effect on mount (see below), then **View → Reload**.                                                                                                                      |
| `src/main/**` or `src/preload/**`    | Restart `pnpm dev`; renderer reload alone is insufficient.                                                                                                                                                                                |
| `src/shared/**`                      | Decide by who runs the changed code: restart `pnpm dev` if main or preload executes it, run `pnpm run build:cli` if the CLI does; if only the renderer does (e.g. a new export only the renderer imports), treat it as `src/renderer/**`. |
| `src/cli/**`                         | Run `pnpm run build:cli`; the CLI is not watched.                                                                                                                                                                                         |
| New renderer dependency              | Run normal `pnpm install`. If bundled dev still serves bare package imports, restart `pnpm dev` using the safe sequence below; a window reload cannot rebuild its dependency graph.                                                       |
| Documentation, tests, or config only | No runtime activation unless the changed config is loaded by a running process.                                                                                                                                                           |

**HMR delivering a module is not the same as the change taking effect.** React Fast Refresh re-renders the component but does not tear down and re-run a mounted `useEffect` whose deps are unchanged, so anything that only happens at mount — a new `setInterval`, event listener, subscription, or any edited effect body behind stable deps — stays dormant until the window reloads. Same for a module-scope side effect that already ran. When the change is of that shape, say **View → Reload** explicitly instead of "HMR picks it up".

For mixed changes, report every required step and use the strictest row. If `pnpm dev` was not started by this session, do not stop the user's process; say that the restart is pending and give the safe sequence: focus the dev window, quit it with `⌘Q`, verify `pgrep -f "Orca from source"` and `lsof -i :5173 -sTCP:LISTEN -P -n`, then relaunch `pnpm dev`. Never recommend `Ctrl+C` or killing the terminal daemon to activate a change. If the change is not packaged or deployed to a production installation, say so explicitly and distinguish that from local-dev activation.

# Activating a Change in a Running `pnpm dev`

Bundled-dev structural renderer updates use a rebuild-before-reload guard; component-body,
CSS and type-only edits keep HMR. Keep its live-update regression green when changing Vite
or Rolldown; see `docs/development.md#bundled-dev-reloads`. Changes under `config/build-plugins/` require
a safe `pnpm dev` restart before the running server uses them.

After adding a renderer dependency, check the live bundled-dev output as well as a fresh browser run. The component-fixture server uses ordinary Vite mode and cannot validate the long-running bundled-dev dependency graph. An installed `cronstrue` worked in a fresh Electron renderer configuration while the live server emitted bare package imports. Restart that server before changing formatter code; the cold check alone does not prove the live instance recovered.

Merging or fast-forwarding the checkout is **not** enough, and how you stop the dev server decides whether live agents survive. Only the renderer is hot.

| What you changed                                                        | What picks it up                                |
| ----------------------------------------------------------------------- | ----------------------------------------------- |
| `src/renderer/**`                                                       | vite HMR — live, unless mount-only (reload)     |
| `src/main/**`, `src/preload/**`, `src/shared/**` run by main or preload | **restart `pnpm dev`**                          |
| `src/cli/**`, `src/shared/**` run by the CLI                            | **`pnpm run build:cli`** — never watched, ~1.5s |

`electron.vite.config.ts` sets no `build.watch`, so electron-vite's "rebuild main → restart electron app" hook never arms: `out/main/` (`index.js` plus about 430 files in `chunks/`, so search the whole folder) is built once at `pnpm dev` startup and never again. A window reload reloads the renderer only. A stale main bundle reads as a _half-applied_ feature — new UI appears, new IPC channel rejects — so confirm with a known-positive control before believing a grep:

```sh
rg -l -F '<a symbol you know is there>' out/main --glob '*.js'   # proves the search works
rg -l -F '<your new symbol>' out/main --glob '*.js'              # nothing => main predates your change
find src/cli src/shared -name '*.ts' -newer out/cli/index.js -print -quit   # any output => CLI stale
```

When updating Vite or Rolldown, run `pnpm run build:electron-vite` and parse every generated renderer chunk. The build can exit successfully while emitting invalid JavaScript.

## Reload the window with View → Reload, not ⌘R

Orca binds no `app.reload` shortcut. On macOS ⌘R is `tab.rename` and, with the embedded browser focused, `browser.reload` (`src/shared/keybindings/definitions-core-2.ts`, `definitions-core-3.ts`) — so telling the user to press ⌘R renames their tab and reloads nothing. The renderer reload is **View → Reload** / **Force Reload** in the menu bar (`src/main/menu/register-app-menu.ts`), which carry no accelerator by design. `app.forceReload` (⌘⇧R) exists but is swallowed by a focused terminal under a `terminal-first` shortcut policy, and matches `browser.hardReload` inside the browser — so name the menu item, not the chord.

## Quit with ⌘Q, not Ctrl+C

`installDevParentSignalQuit` (`src/main/startup/configure-process.ts`) traps `SIGINT`/`SIGTERM` and takes the `shutdownDaemon()` path, which synthesizes `pty:exit` for every active session — **Ctrl+C in the dev terminal reaps every live agent.** ⌘Q takes `disconnectDaemon()` and leaves the PTYs alive for warm reattach. So: ⌘Q the dev window first, then restart. Same reason `pnpm dev` wants `nohup … & disown` rather than a shell that can die.

Do **not** kill the terminal daemon to pick up a change. It is versioned by `package.json`'s version string, so an unchanged version means it is adopted and every agent survives the restart; killing it buys nothing and costs every session.

## Verify teardown before relaunching

⌘Q quits the **focused instance only** — an unfocused or windowless one keeps running old code, and its panes keep executing its stale main bundle.

```sh
pgrep -f "Orca from source"              # must be empty
lsof -i :5173 -sTCP:LISTEN -P -n         # must be empty, or the next `pnpm dev` attaches to a stale server
```

Use plain `kill <pid>` on a survivor, never `kill -9` — the latter skips the flush that preserves the pane→session mapping. And kill stale instances **before** exercising a change that adds a persisted field: all dev instances share `orca-dev/profiles/local-default/orca-data.json` last-writer-wins, and an instance that predates your field writes it back out at its default.

## Dev runs a different profile than the installed app

`pnpm dev` uses `orca-dev` userData, the packaged app uses `orca`, which is what lets both run at once. Your real workspaces, automations and settings are not in the dev profile. To exercise a change against real records, quit the packaged app first (one profile, one single-instance lock) and run:

```sh
ORCA_DEV_USER_DATA_PATH="$HOME/Library/Application Support/orca" pnpm dev
```

For macOS computer-use changes, preserve validated window identity and per-press target checks; see [computer-use behavior](docs/site/content/docs/cli/computer-use.mdx).

# Agent Sessions

Native Codex account login seeds shared skills first. Repair only empty or marked built-in-only skills folders, retain one original, and preserve account-local custom skills and unrelated links.

On Codex terminal resume, omit repeated `--add-dir` only for exact roots in the verified session's latest settings. Preserve fresh launches, forks and stored recipes.

Codex non-blocking questions keep terminal agents waiting for input while work continues. Preserve question tracking, host-routed skip inference and terminal-backed Chat card deduplication; see [Codex questions](docs/site/content/docs/agents/codex.mdx).

Agent credential profiles fail closed: every launch deletes the managed variables and sets a profile's values only for local, signed, bound git-project worktrees. Keep editing window-only; the CLI may list bindings and request a binding change that applies only after owner confirmation in the window. Keep shared-service variables on private OpenCode launches; see [agent credential profiles](docs/readme/agent-credential-profiles.md).

`orca settings` exposes each `GlobalSettings` key by its tier in `SETTINGS_KEY_POLICY` (`src/shared/settings-cli/`); `tsc` fails until a new key is classified. Classify unsure keys `read`, keep keys upstream refuses from agents out of `write` and `owner`, and send `owner` writes through the owner approval sheet; see [CLI settings](docs/site/content/docs/cli/reference.mdx#settings).

## Resuming vs. Forking an Agent Session

A wake, a cold restore and an Agent Session History resume all reuse the provider's session id; a session fork must mint a new one. Two panes resuming the same Claude id append to one transcript, because the dedupe guard is worktree-scoped. Before touching either argv builder (`src/shared/agent-launch/startup/agent-resume-argv.ts`, `src/shared/agent-session-fork-resume-argv.ts`), or adding a second forkable agent, read [`docs/reference/agent-session-fork-argv.md`](./docs/reference/agent-session-fork-argv.md).

A named terminal session fork into a new workspace must create a separate branch, never adopt an existing one. Leave unnamed forks on the automatic naming path.

## Agent Terminal Screens

A rule that reads what an agent CLI paints on a terminal — readiness, blocked prompts, idle, interrupted — must be written against a captured transcript, not a remembered screen. Use `config/scripts/diagnostics/terminal-transcripts/capture-agent-pty-transcript.mjs` to keep escapes and wrapping intact and scrub account identifiers before they reach git; [`docs/reference/agent-pty-transcript-capture.md`](./docs/reference/agent-pty-transcript-capture.md) covers its traps.

A Claude pane's derived tail is **empty** — it repaints in place, so every rule over `buildPreview` is blind to it. Read `readTerminal(handle, { screen: true })` instead, and replay a fixture at the PTY size its `.meta.json` records or the screen rewraps into text no terminal ever showed. Claude also emits no hook at all on a user interrupt; `src/shared/agent-hook-listener/providers/claude/lifecycle/claude-terminal-interrupt.ts` settles it from the Escape keypress and the title going idle.
