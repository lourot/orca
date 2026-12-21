import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AwakeBlockerType } from './electron-awake-blocker'
import { MacosSystemSleepAssertion } from './macos-system-sleep-assertion'

const LOCK = 'logind sleep lock'

const system = vi.hoisted(() => ({
  systemd: 257,
  grantsLock: true,
  locks: new Set<EventEmitter>()
}))

vi.mock('@orca/process-host', () => ({
  runProcess: async () => ({ stdout: `systemd ${system.systemd} (${system.systemd}.1)\n` }),
  spawnProcess: () => {
    const stdin = new PassThrough()
    const child = Object.assign(new EventEmitter(), {
      kill: () => true,
      stdin,
      stdout: system.grantsLock ? stdin.pipe(new PassThrough()) : new PassThrough()
    })
    if (system.grantsLock) {
      system.locks.add(child)
      stdin.on('close', () => system.locks.delete(child))
    }
    return child
  }
}))

// Streams and the version check settle through setImmediate turns, never through time.
async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve))
  }
}

// The screen's share of keep-awake has flipped by accident before.
async function createService(
  platform: 'darwin' | 'linux' | 'win32',
  options: { caffeinateMissing?: boolean } = {}
) {
  const { AgentAwakeService } = await import('./agent-awake-service')
  const electronHolds = new Map<number, AwakeBlockerType>()
  const caffeinateHolds = new Set<string>()
  let nextId = 0
  const service = new AgentAwakeService({
    blocker: {
      start: (type) => {
        electronHolds.set(nextId, type)
        return nextId++
      },
      stop: (id) => void electronHolds.delete(id),
      isStarted: (id) => electronHolds.has(id)
    },
    logger: { debug: vi.fn(), warn: vi.fn() },
    macosAssertion: new MacosSystemSleepAssertion({
      logger: { debug: vi.fn(), warn: vi.fn() },
      platform,
      spawn: (_command, args) => {
        if (options.caffeinateMissing) {
          throw new Error('spawn /usr/bin/caffeinate ENOENT')
        }
        const flags = args.slice(0, args.indexOf('-w')).join(' ')
        caffeinateHolds.add(flags)
        return Object.assign(new EventEmitter(), { kill: () => caffeinateHolds.delete(flags) })
      }
    }),
    platform,
    powerMonitor: null
  })
  const held = () => [
    ...caffeinateHolds,
    ...Array.from(system.locks, () => LOCK),
    ...electronHolds.values()
  ]
  return { service, held }
}

describe('keep the screen on', () => {
  beforeEach(() => {
    vi.resetModules()
    Object.assign(system, { systemd: 257, grantsLock: true })
    system.locks.clear()
  })

  it('on macOS holds the display only while on, and releases everything when off', async () => {
    const { service, held } = await createService('darwin')
    service.setMode('on')
    expect(held()).toEqual(['-i -s'])
    service.setKeepScreenOn(true)
    expect(held()).toEqual(['-d -i -s'])
    service.setKeepScreenOn(false)
    expect(held()).toEqual(['-i -s'])
    service.setKeepScreenOn(true)
    service.setMode('off')
    expect(held()).toEqual([])
    expect(await service.needsScreenOn()).toBe(false)
    service.dispose()
  })

  it('on macOS restores a saved preference before the first hold', async () => {
    const { service, held } = await createService('darwin')
    service.setKeepScreenOn(true)
    expect(held()).toEqual([])
    service.setMode('on')
    expect(held()).toEqual(['-d -i -s'])
    service.dispose()
    expect(held()).toEqual([])
  })

  it('on macOS without caffeinate switches the Electron fallback with the preference', async () => {
    const { service, held } = await createService('darwin', { caffeinateMissing: true })
    service.setMode('on')
    expect(held()).toEqual(['prevent-app-suspension'])
    service.setKeepScreenOn(true)
    expect(held()).toEqual(['prevent-display-sleep'])
    service.dispose()
    expect(held()).toEqual([])
  })

  it('on Windows always holds the display, since this build cannot read the sleep model', async () => {
    const { service, held } = await createService('win32')
    service.setMode('on')
    expect(held()).toEqual(['prevent-display-sleep'])
    expect(await service.needsScreenOn()).toBe(true)
    service.dispose()
  })

  it('lets the display go only while the lock is really held', async () => {
    const { service, held } = await createService('linux')
    service.setMode('on')
    expect(held()).toEqual([LOCK, 'prevent-display-sleep'])
    await vi.waitFor(() => expect(held()).toEqual([LOCK]))
    expect(service.getStatus().active).toBe(true)

    service.setKeepScreenOn(true)
    expect(held()).toEqual([LOCK, 'prevent-display-sleep'])
    service.setKeepScreenOn(false)
    expect(held()).toEqual([LOCK])

    for (const lock of system.locks) {
      lock.emit('exit', 1, null)
    }
    await vi.waitFor(() => expect(held()).toEqual(['prevent-display-sleep']))
    service.dispose()
    expect(held()).toEqual([])
  })

  it('keeps the display while logind has not granted the lock', async () => {
    system.grantsLock = false
    const { service, held } = await createService('linux')
    service.setMode('on')
    await settle()
    service.setStatuses([])
    expect(held()).toEqual(['prevent-display-sleep'])
    service.dispose()
  })

  it('keeps the display where logind ignores a lock held by the same user', async () => {
    system.systemd = 256
    const { service, held } = await createService('linux')
    service.setMode('on')
    await settle()
    service.setStatuses([])
    expect(held()).toEqual([LOCK, 'prevent-display-sleep'])
    expect(await service.needsScreenOn()).toBe(true)
    service.dispose()
  })
})
