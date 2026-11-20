import { describe, expect, it, vi } from 'vitest'
import { existsSyncMock, spawnMock } from './pty-ipc-mock-registry'
import { posixOnlyIt, makeDisposable } from './pty-ipc-test-constants'
import { setupPtyIpcSuite } from './pty-ipc-test-harness'
import { registerPtyHandlers } from './register-handlers'
import { getLocalPtyProvider } from './provider/registry'
import { join } from 'node:path'
// Wrapper roots are content-addressed.
import { getShellReadyWrapperRoot } from '../../providers/local-pty/local-pty-shell-ready-wrapper-root'

vi.mock('electron', () => import('./pty-ipc-mock-registry').then((m) => m.electronModuleMock()))
vi.mock('fs', () => import('./pty-ipc-mock-registry').then((m) => m.fsModuleMock()))
vi.mock('node-pty', () => import('./pty-ipc-mock-registry').then((m) => m.nodePtyModuleMock()))
vi.mock('node:child_process', async (importOriginal) =>
  (await import('./pty-ipc-mock-registry')).childProcessModuleMock(await importOriginal())
)
vi.mock('../../opencode/hook-service', () =>
  import('./pty-ipc-mock-registry').then((m) => m.openCodeHookServiceModuleMock())
)
vi.mock('../../mimo/hook-service', () =>
  import('./pty-ipc-mock-registry').then((m) => m.mimoHookServiceModuleMock())
)
vi.mock('../../agent-hooks/server', () =>
  import('./pty-ipc-mock-registry').then((m) => m.agentHookServerModuleMock())
)
vi.mock('../../pi/titlebar-extension-service', () =>
  import('./pty-ipc-mock-registry').then((m) => m.piTitlebarExtensionModuleMock())
)
vi.mock('../../pty/shell-startup/pwsh', () =>
  import('./pty-ipc-mock-registry').then((m) => m.pwshModuleMock())
)
vi.mock('../../wsl/filesystem/unc-path-access', async (importOriginal) =>
  (await import('./pty-ipc-mock-registry')).wslModuleMock(await importOriginal())
)
vi.mock('../../telemetry/client', () =>
  import('./pty-ipc-mock-registry').then((m) => m.telemetryClientModuleMock())
)
vi.mock('../../telemetry/classify-error', () =>
  import('./pty-ipc-mock-registry').then((m) => m.classifyErrorModuleMock())
)
vi.mock('../../cli/linux-terminal-orca-cli-shim', () =>
  import('./pty-ipc-mock-registry').then((m) => m.linuxCliShimModuleMock())
)
vi.mock('../../memory/pty-registry', () =>
  import('./pty-ipc-mock-registry').then((m) => m.ptyRegistryModuleMock())
)
vi.mock('../../agent-hooks/migration-unsupported-pty-state', () =>
  import('./pty-ipc-mock-registry').then((m) => m.migrationUnsupportedPtyModuleMock())
)
vi.mock('../../codex/configuration/homes/codex-pane-account-registry', () =>
  import('./pty-ipc-mock-registry').then((m) => m.codexPaneAccountRegistryModuleMock())
)
vi.mock('../../codex/history/index/codex-state-db-backfill-recovery', () =>
  import('./pty-ipc-mock-registry').then((m) => m.codexBackfillRecoveryModuleMock())
)

describe('registerPtyHandlers', () => {
  const { handlers, mainWindow } = setupPtyIpcSuite()

  posixOnlyIt('prefers args.env.SHELL and normalizes the child env after fallback', async () => {
    const originalShell = process.env.SHELL
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    existsSyncMock.mockImplementation(
      (targetPath: string) => targetPath !== '/opt/homebrew/bin/bash'
    )

    try {
      process.env.SHELL = '/bin/bash'

      registerPtyHandlers(mainWindow as never)
      await handlers.get('pty:spawn')!(null, {
        cols: 80,
        rows: 24,
        cwd: '/tmp',
        worktreeId: 'repo-1::/tmp',
        env: { SHELL: '/opt/homebrew/bin/bash' }
      })

      expect(spawnMock).toHaveBeenCalledTimes(1)
      expect(spawnMock).toHaveBeenCalledWith(
        '/bin/zsh',
        ['-l'],
        expect.objectContaining({
          cwd: '/tmp',
          env: expect.objectContaining({
            SHELL: '/bin/zsh',
            ORCA_OPENCODE_CONFIG_DIR: '/tmp/orca-opencode-config',
            ORCA_SHELL_FEATURES: 'overlay,history,markers',
            ZDOTDIR: join(getShellReadyWrapperRoot(), 'zsh')
          })
        })
      )
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Primary shell "/opt/homebrew/bin/bash" failed')
      )
    } finally {
      warnSpy.mockRestore()
      if (originalShell === undefined) {
        delete process.env.SHELL
      } else {
        process.env.SHELL = originalShell
      }
    }
  })
  // Recovery reload must preserve live local PTYs until restore re-adopts them (#5787).
  it.each([
    ['after the reloaded page finished loading', true],
    ['before the reloaded page finished loading', false]
  ])(
    'a local PTY reattached %s survives the next reload, and dies within two more unclaimed',
    async (_name, loadBeforeReattach) => {
      const reattachedKill = vi.fn()
      const forgottenKill = vi.fn()
      const runtime = {
        setPtyController: vi.fn(),
        onPtySpawned: vi.fn(),
        onPtyData: vi.fn(),
        onPtyExit: vi.fn(),
        preAllocateHandleForPty: vi.fn()
      }
      registerPtyHandlers(
        mainWindow as never,
        runtime as never,
        undefined,
        undefined,
        undefined,
        undefined,
        { isRecoveryReloadInFlight: vi.fn(() => false) }
      )
      const didFinishLoadHandlers = mainWindow.webContents.on.mock.calls
        .filter(([eventName]) => eventName === 'did-finish-load')
        .map(([, handler]) => handler as () => void)
      const didFinishLoad = (): void => didFinishLoadHandlers.forEach((handler) => handler())
      const spawnWithKill = async (kill: () => void, pid: number): Promise<{ id: string }> => {
        spawnMock.mockReturnValue({
          onData: vi.fn(() => makeDisposable()),
          onExit: vi.fn(() => makeDisposable()),
          write: vi.fn(),
          resize: vi.fn(),
          kill,
          process: 'zsh',
          pid
        })
        const spawned: unknown = await handlers.get('pty:spawn')!(null, { cols: 80, rows: 24 })
        if (!spawned || typeof spawned !== 'object' || !('id' in spawned)) {
          throw new Error('pty:spawn returned no id')
        }
        return { id: String(spawned.id) }
      }
      const reattached = await spawnWithKill(reattachedKill, 111)
      await spawnWithKill(forgottenKill, 222)

      if (loadBeforeReattach) {
        didFinishLoad()
      }
      // Stable-pane restore reattaches through the provider (stable-pane-attach.ts).
      const reattach = await getLocalPtyProvider().spawn({
        cols: 80,
        rows: 24,
        sessionId: reattached.id,
        attachOnly: true
      })
      expect(reattach.isReattach).toBe(true)
      if (!loadBeforeReattach) {
        didFinishLoad()
      }
      didFinishLoad()

      expect(forgottenKill).toHaveBeenCalled()
      expect(reattachedKill).not.toHaveBeenCalled()
      const ids = (await getLocalPtyProvider().listProcesses()).map((info) => info.id)
      expect(ids).toContain(reattached.id)

      // Attaching renews the lease, not forever: no page reattaches it again.
      didFinishLoad()
      didFinishLoad()
      expect(reattachedKill).toHaveBeenCalled()
    }
  )
})
