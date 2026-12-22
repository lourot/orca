import { withClaudeAgentViewPlugin } from '../../../../shared/agent-hook-listener/providers/claude/view/claude-agent-view-launch'
import { resolveStartupShell } from '../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import {
  mergePtyEnvDeletions,
  removeCodexHomeDeletionRequests,
  getInheritedAgentHookEnvKeysToDelete,
  getInheritedAgentSessionStampEnvKeysToDelete
} from './host-env/pi-agent'
import { promoteAgentTeamsShimPath, deleteRequestedEnvKeys } from './host-env/path'
import { resolveConfiguredTerminalShellArgs } from './configured-terminal-shell-args'
import { ptySizes } from './delivery/visibility-state'
import {
  canonicalClaudeSessionStampEnvKey,
  stripInheritedClaudeSessionEnv
} from '../../../shared/agent-launch/startup/claude-parent-session-env'
import { shouldSeedPreAttachPtySize } from './delivery/attached-pty-size'
import { applyAgentCredentialsToPtyLaunch } from '../../agent-credentials/pty-agent-credentials'

type TrustInput = Parameters<typeof applyAgentWorkspaceTrustToSpawn>[0]

export type PtySpawnLaunchOptionsInput = {
  args: {
    cols: number
    rows: number
    launchAgent?: unknown
    command?: string
    commandDelivery?: PtySpawnOptions['commandDelivery']
    startupCommandDelivery?: PtySpawnOptions['startupCommandDelivery']
    worktreeId?: string
    trustWorktreeId?: string
    tabId?: unknown
    connectionId?: string | null
    shellOverride?: string
    telemetry?: { agent_kind?: unknown }
  }
  env: Record<string, string> | undefined
  /** Mutated: OpenCode prep may add the keys its launch must drop. */
  envToDelete: string[]
  launchCommand: string | undefined
  cwd: string | undefined
  /** Window only: the renderer validated cwd; a daemon re-validates it in its own process. */
  prevalidatedCwd?: string
  isDaemonHostSpawn: boolean
  preAdoptedStablePane: boolean
  isNewSession: boolean
  codexRuntime: CodexAccountSelectionTarget['runtime']
  expectedWslDistro: string | null
  requestedAgentTeamsPath: string | undefined
  selectedCodexHomePath: string | null
  shellOverride: string | undefined
  gitBashAvailable?: boolean
  paneKey: string | null | undefined
  sessionId: string | undefined
  /** Each lane's own admission rule for which caller intents reach the provider. */
  spawnIntent: PtySpawnOptions['spawnIntent']
  /** Host history is sampled before preparation; otherwise read it after OpenCode preparation. */
  historyIsolationEnabled?: boolean
  headlessHost?: boolean
  getSettings?: () => GlobalSettings | undefined
  store: TrustInput['store']
  claudeAuth: TrustInput['claudeAuth']
}

export async function assemblePtySpawnLaunchOptions(input: PtySpawnLaunchOptionsInput): Promise<{
  spawnOptions: PtySpawnOptions
  env: Record<string, string> | undefined
  launchCommand: string | undefined
  /** What the host's MCP server list gave the pane; null when it was left as main leaves it. */
  terminalMcp: TerminalMcpPaneLaunch | null
}> {
  const { args } = input
  const connectionId = args.connectionId ?? undefined
  const launchAgent = isTuiAgent(args.launchAgent) ? args.launchAgent : undefined
  const isLocalHostShell = !connectionId && input.codexRuntime !== 'wsl'
  const shouldResolveLocalGitBash = isLocalHostShell && input.expectedWslDistro === null
  const resolveLocalShell = (shell: string | undefined) =>
    process.platform === 'win32' && input.gitBashAvailable !== undefined
      ? (resolveAvailableWindowsTerminalShell(shell, input.gitBashAvailable) ?? shell)
      : resolveEffectiveWindowsTerminalShellAsync(shell)
  const effectiveShellOverride =
    shouldResolveLocalGitBash && input.shellOverride !== undefined
      ? await resolveLocalShell(input.shellOverride)
      : input.shellOverride
  const effectiveWindowsShell = shouldResolveLocalGitBash
    ? (effectiveShellOverride ??
      (await resolveLocalShell(input.getSettings?.()?.terminalWindowsShell)))
    : (input.shellOverride ?? input.getSettings?.()?.terminalWindowsShell)
  const shell = resolveStartupShell(
    input.codexRuntime === 'wsl' ? 'linux' : process.platform,
    resolveLocalWindowsAgentStartupShell({
      platform: process.platform,
      isRemote: !isLocalHostShell,
      terminalWindowsShell: effectiveWindowsShell
    })
  )
  const openCodeLaunch = await prepareOpenCodePtyLaunch({
    command: input.launchCommand,
    agent: launchAgent,
    env: input.env,
    envToDelete: input.envToDelete,
    cwd: input.cwd,
    connectionId,
    isFreshLaunch: !input.preAdoptedStablePane && input.launchCommand !== undefined,
    shell,
    ...(input.codexRuntime === 'wsl'
      ? { wsl: { distro: input.expectedWslDistro ?? undefined } }
      : {})
  })
  let env = openCodeLaunch.env
  const pluginDir = !connectionId ? env?.ORCA_CLAUDE_AGENT_VIEW_PLUGIN_DIR : undefined
  const launchCommand =
    pluginDir && openCodeLaunch.command
      ? withClaudeAgentViewPlugin(openCodeLaunch.command, pluginDir, shell)
      : openCodeLaunch.command
  env = applyAgentCredentialsToPtyLaunch({
    env,
    envToDelete: input.envToDelete,
    worktreeId: args.worktreeId,
    local: !connectionId && input.codexRuntime !== 'wsl',
    launchAgent,
    launchCommand,
    shell
  })
  promoteAgentTeamsShimPath(env, input.requestedAgentTeamsPath)
  const spawnOptions: PtySpawnOptions = {
    cols: args.cols,
    rows: args.rows,
    cwd: input.cwd,
    ...(input.prevalidatedCwd && !input.isDaemonHostSpawn
      ? { prevalidatedCwd: input.prevalidatedCwd }
      : {}),
    env,
    historyIsolationEnabled:
      input.historyIsolationEnabled ?? settings?.terminalScopeHistoryByWorktree ?? true,
    ...(input.isNewSession ? { isNewSession: true } : {}),
    envToDelete: input.envToDelete
  }
  if (!connectionId && !input.isDaemonHostSpawn) {
    spawnOptions.codexHomePathOverride = { value: input.selectedCodexHomePath }
  }
  const noDaemonLaunch = planCodexNoDaemonLaunch({
    command: launchCommand,
    executesOnThisHost: !connectionId && input.codexRuntime !== 'wsl',
    shellOverride: effectiveShellOverride,
    env,
    envToDelete: input.envToDelete,
    cwd: input.cwd
  })
  const command = noDaemonLaunch ? await noDaemonLaunch : launchCommand
  if (command !== undefined) {
    spawnOptions.command =
      !connectionId && inlineImagesEnabled && !input.envToDelete.includes('KITTY_WINDOW_ID')
        ? withCodexStartupImageCommand(command, shell)
        : command
  }
  if (rootLaunch) {
    spawnOptions.startupNotice = rootLaunch.notice
  }
  if (args.commandDelivery !== undefined) {
    spawnOptions.commandDelivery = args.commandDelivery
  }
  if (args.startupCommandDelivery !== undefined) {
    spawnOptions.startupCommandDelivery = args.startupCommandDelivery
  }
  if (launchAgent) {
    spawnOptions.launchAgent = launchAgent
  }
  if (args.worktreeId !== undefined) {
    spawnOptions.worktreeId = args.worktreeId
  }
  if (input.spawnIntent) {
    spawnOptions.spawnIntent = input.spawnIntent
  }
  const startupIngress = getStartupTerminalIngressIntent(args)
  if (startupIngress) {
    spawnOptions.startupIngress = startupIngress
  }
  const trustWrite = applyAgentWorkspaceTrustToSpawn({
    launchAgent: args.launchAgent,
    worktreeId: args.worktreeId,
    trustWorktreeId: args.trustWorktreeId,
    cwd: input.cwd,
    store: input.store,
    isFreshLaunch: !input.preAdoptedStablePane && launchCommand !== undefined,
    settings: input.getSettings?.(),
    env,
    claudeAuth: input.claudeAuth,
    wslDistro: input.expectedWslDistro,
    connectionId: connectionId ?? null,
    codexHome: input.selectedCodexHomePath,
    spawnOptions
  })
  if (trustWrite) {
    await trustWrite
  }
  if (input.paneKey) {
    spawnOptions.paneKey = input.paneKey
  }
  if (typeof args.tabId === 'string' && args.tabId.length > 0 && args.tabId.length <= 512) {
    spawnOptions.tabId = args.tabId
  }
  if (input.sessionId !== undefined) {
    spawnOptions.sessionId = input.sessionId
  }
  if (!connectionId) {
    if (input.getSettings?.()?.experimentalRustTerminalHost === true) {
      spawnOptions.useRustPtyHost = true
    }
    await injectTerminalProjectEnv({
      store: input.store,
      worktreeId: args.worktreeId,
      spawnOptions,
      env
    })
    // Daemon spawns must honor saved Windows shell preference too.
    if (effectiveShellOverride !== undefined) {
      spawnOptions.shellOverride = effectiveShellOverride
    }
    spawnOptions.terminalShellArgs = resolveConfiguredTerminalShellArgs({
      connectionId,
      requestedShellOverride: args.shellOverride,
      launchCommand,
      settings: input.getSettings?.()
    })
    if (process.platform === 'win32') {
      // Preserve the PowerShell implementation choice across both provider paths.
      spawnOptions.terminalWindowsWslDistro = input.expectedWslDistro
      spawnOptions.terminalWindowsPowerShellImplementation = input.getSettings
        ? (input.getSettings()?.terminalWindowsPowerShellImplementation ?? 'auto')
        : undefined
    }
  }
  return { spawnOptions, env, launchCommand, terminalMcp: mcp.pane }
}

export type PtySpawnSizeSeed = {
  cachedBeforeAttach: { cols: number; rows: number } | undefined
  /** The request was a default or a hidden placeholder, not a measured grid. */
  startGridUnmeasured: boolean
  rollback: (options?: { reattachId?: string; exitedBeforeSpawnReply?: boolean }) => void
}

/** Samples and seeds geometry only when preparation reaches this resource. */
export function seedPtySpawnSize(input: {
  sessionId: string | undefined
  sessionAppId: string | undefined
  isFreshSessionId: boolean
  requestIsUnmeasured: boolean
  startGridUnmeasured: boolean
  cols: number
  rows: number
}): PtySpawnSizeSeed {
  const key = input.sessionAppId ?? input.sessionId
  const cachedBeforeAttach = key !== undefined ? ptySizes.get(key) : undefined
  if (
    input.sessionId !== undefined &&
    shouldSeedPreAttachPtySize({
      isFreshSessionId: input.isFreshSessionId,
      hasCachedSize: cachedBeforeAttach !== undefined,
      requestIsUnmeasured: input.requestIsUnmeasured
    })
  ) {
    // Daemon output can precede the reply; the grid must exist before byte zero.
    ptySizes.set(key!, { cols: input.cols, rows: input.rows })
  }
  return {
    cachedBeforeAttach,
    startGridUnmeasured: input.startGridUnmeasured,
    rollback: (options) => {
      if (input.sessionId === undefined || key === options?.reattachId) {
        return
      }
      if (cachedBeforeAttach && !options?.exitedBeforeSpawnReply) {
        ptySizes.set(key!, cachedBeforeAttach)
      } else {
        ptySizes.delete(key!)
      }
    }
  }
}

/** Takes the acquired seed so teardown and outer failure cannot restore it twice. */
export function restoreProvisionalPtySize(
  state: { provisionalPtySize: PtySpawnSizeSeed | undefined },
  options?: Parameters<PtySpawnSizeSeed['rollback']>[0]
): void {
  const seed = state.provisionalPtySize
  state.provisionalPtySize = undefined
  seed?.rollback(options)
}
