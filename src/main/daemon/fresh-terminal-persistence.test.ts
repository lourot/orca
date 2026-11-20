import { beforeEach, expect, it, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
})

type Installed = 'none' | 'degraded' | 'router'

async function persistenceAfter(installed: Installed, settled: boolean) {
  const state = await import('./daemon-provider-state')
  const { DegradedDaemonPtyProvider } = await import('./degraded-daemon-pty-provider')
  const { DaemonPtyRouter } = await import('./daemon-pty-router')
  const { DaemonSpawner } = await import('./daemon-spawner')
  const spawner = Object.create(DaemonSpawner.prototype)
  if (installed === 'degraded') {
    state.installDaemonProvider(spawner, Object.create(DegradedDaemonPtyProvider.prototype))
  } else if (installed === 'router') {
    state.installDaemonProvider(spawner, Object.create(DaemonPtyRouter.prototype))
  }
  if (settled) {
    state.markDaemonStartupSettled()
  }
  return state.getFreshTerminalPersistence()
}

it.each<[string, Installed, boolean, { persistent: boolean; canRestartDaemon: boolean }]>([
  [
    'startup still pending reads as persistent',
    'none',
    false,
    { persistent: true, canRestartDaemon: false }
  ],
  [
    'failed startup: in-process terminals, only an Orca restart helps',
    'none',
    true,
    { persistent: false, canRestartDaemon: false }
  ],
  [
    'degraded daemon: in-process terminals, Manage Sessions restart helps',
    'degraded',
    true,
    { persistent: false, canRestartDaemon: true }
  ],
  [
    'healthy daemon router keeps new terminals',
    'router',
    true,
    { persistent: true, canRestartDaemon: true }
  ]
])('%s', async (_name, installed, settled, expected) => {
  expect(await persistenceAfter(installed, settled)).toEqual(expected)
})
