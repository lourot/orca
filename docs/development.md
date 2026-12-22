# Orca Development Environment

Setup details beyond [`CONTRIBUTING.md`](../.github/CONTRIBUTING.md).

## Prerequisites

Install Node 24, the pnpm version in `packageManager` in [`package.json`](../package.json), and the Bun version in [`config/.bun-version`](../config/.bun-version).

The server, its workers, and its packaged dependencies target Node 24. The compatibility launcher and CLI still target Node 18; the launcher hands off to bundled Node 24 before loading server code. WSL guest programs and host discovery retain their Node 18 minimum. Keep Node 24 APIs and server imports out of these host compatibility paths. Running an unpackaged server directly requires Node 24 or newer.

`corepack enable` needs Corepack 0.34.5 or newer (`npm install -g corepack@latest`). On Windows it fails with `EPERM` outside an elevated shell when Node is in `C:\Program Files\nodejs`; run `npm install -g pnpm@<that version>` instead.

`pnpm install` compiles native modules such as `node-pty`, so a fresh machine also needs:

- **macOS**: Xcode Command Line Tools (`xcode-select --install`).
- **Windows**: Python 3 and Visual Studio Build Tools with the "Desktop development with C++" workload.
- **Linux**: a C++ toolchain, Python 3, Electron's libraries, and `xvfb` (used by `*.electron.test.ts` when `DISPLAY` is unset). On Ubuntu 24.04+ and Debian 13+ (older releases name the last package `libasound2`):

  ```bash
  sudo apt-get update && sudo apt-get install -y build-essential python3 xvfb libgtk-3-0 libnss3 libgbm1 libasound2t64
  ```

### Mobile companion in dev

The mobile companion downloads its UI from `out/mobile-web`. `pnpm dev` does not build
that bundle. Before connecting a recent mobile app to a source checkout, run:

```sh
pnpm -C mobile install --frozen-lockfile
pnpm build:mobile-web
```

Re-run the install whenever `mobile/pnpm-lock.yaml` changes, and rebuild after changing
the mobile UI. Restart the desktop after building: it caches both the bundle manifest
and a missing-bundle result until restart. A missing bundle can appear on the phone as
an unsupported or outdated desktop; changing the desktop version string does not fix it.

Android reports keyboard height above the navigation bar. Bottom search bars and
full-height drawers replace safe-area padding while typing, so they add the bottom
inset back with `edgeToEdgeKeyboardInset`. The terminal keeps its padding and uses
the reported height directly.

## Dev Profiles and Parallel Instances

`pnpm dev` in a linked Git worktree uses its own profile, renderer port (from 15200), and CDP port (from 9333), so worktrees run side by side. The main checkout uses the shared `orca-dev` profile. The chosen profile and ports are printed on an `ORCA_DEV_INSTANCE` line and written to `out/dev-instance.json`.

| Option                                                                  | Effect                                                     |
| ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| `pnpm dev --shared-profile` or `ORCA_DEV_PROFILE=shared`                | Use the shared `orca-dev` profile                          |
| `pnpm dev --worktree-profile` or `ORCA_DEV_PROFILE=worktree`            | Use a per-worktree profile, including in the main checkout |
| `ORCA_DEV_USER_DATA_PATH=<dir>`                                         | Use an explicit profile directory                          |
| `REMOTE_DEBUGGING_PORT=<port>`, `ORCA_DEV_RENDERER_PORT=<port>`         | Pin a port                                                 |
| `pnpm dev --seed-profile[=<dir>]` or `ORCA_DEV_SEED_PROFILE=<dir or 1>` | Seed an empty profile on first launch                      |

After a worktree is removed and no process still uses its profile, a later `pnpm dev` can automatically delete that profile and its saved state. Back up any state you need before removing the worktree; the `userData` field in `ORCA_DEV_INSTANCE` or `out/dev-instance.json` gives the profile directory.

Seeding copies projects, workspaces, settings, SSH targets, and the Orca account session from another profile (default `orca-dev`, else the installed app's). Seed from `orca-dev` if you need to stay signed in: dev builds cannot decrypt secrets the installed app encrypted.

```bash
pnpm dev:seed-profile [--from=<profile dir>] [--to=<profile dir>] [--reset]
pnpm dev:fresh [--keep] [--seed-from[=<profile dir>]]   # temporary profile, removed on exit
```

## Installs and Builds

- Local installs use pnpm's global virtual store (`~/pnpm/store`) shared by all worktrees. Do not keep a `node_modules` in your home directory: it hides missing-dependency bugs. Set `ORCA_PNPM_GLOBAL_VIRTUAL_STORE=0` in your shell to opt out.
- Before a cross-architecture build (including `pnpm build:mac`, which builds x64 and arm64), run `pnpm install:release`.
- On Linux, `pnpm build`, `pnpm build:native`, and packaging need a running Docker daemon for the clipboard helper. For native Wayland development, run `pnpm build:native` before `pnpm dev`. See the [clipboard build guide](../native/wayland-clipboard/README.md#building-and-testing).

## Bundled Dev Reloads

Bundled dev reloads the renderer when project modules change their runtime imports or exports,
or when modules are created or deleted. It waits for a successful rebuild before reloading;
ordinary component-body, CSS and type-only edits retain HMR. A reload can reset temporary UI
state. Edits to `.cjs`/`.cts` inputs also reload. The policy is conservative: a structural
change makes each connected client reload on its next bundled update, even if it did not
load that particular module. Only pages with the injected reload bridge register; workers
keep Vite's normal behavior. This guard uses Vite 8.4's per-client bundled-update protocol: run
`tests/e2e/renderer-bundled-hmr.spec.ts` when updating Vite or Rolldown. Restart `pnpm dev`
once after changing the guard's configuration so the running server loads it.

Vite and its Rolldown dependency are pinned together. Keep Rolldown within Vite's declared range
when updating either package so Vite can rewrite its generated preload markers.

## Titlebar App Name

On macOS, use **Settings → Appearance → Interface → Advanced → Titlebar app name** to
rename the label next to the sidebar toggle. Changes save to your profile. Leave the
field blank to restore the fork default. The build version is appended automatically,
followed by `-YYYYMMDD` from the latest non-`temp:` commit on the first-parent history.
The date uses the committer's recorded timezone and is captured at dev startup or build
time; uncommitted edits do not advance it. If Git or history is unavailable, the date
is omitted. This optional lookup leaves the existing source-commit build requirement
unchanged. Turn off **Show Titlebar App Name** to hide the whole label.

## Troubleshooting

- Slow main-process rebuilds: set `ORCA_DEV_MAIN_SOURCEMAPS=0` before `pnpm dev` when you don't need main-process source maps.
- Renderer misbehaving in dev: set `ORCA_DEV_BUNDLED=0` to turn off bundled dev mode, and report it.
- Test passes alone but fails after others: add `// @orca-isolated-worker` to the file; `ORCA_VITEST_ISOLATE_EVERY_FILE=1` isolates every file to confirm a leak. Windows always isolates every file, because native addons kept across files corrupt the heap.
- Slow typechecks: where supported, `pnpm tc` keeps incremental caches in `.cache/typecheck/`; delete it to force a fresh check.
