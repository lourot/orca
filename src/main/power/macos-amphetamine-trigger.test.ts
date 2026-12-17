import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { MacosAmphetamineTrigger } from './macos-amphetamine-trigger'

function helper() {
  return Object.assign(new EventEmitter(), { stdin: new PassThrough() })
}

describe('MacosAmphetamineTrigger', () => {
  it('releases the old pipe and ignores its delayed exit after a replacement starts', () => {
    const first = helper()
    const second = helper()
    const trigger = new MacosAmphetamineTrigger(
      vi.fn(),
      vi.fn(() => second).mockReturnValueOnce(first)
    )
    trigger.start()
    trigger.stop()
    expect(first.stdin.destroyed).toBe(true)
    trigger.start()
    second.emit('spawn')
    first.emit('exit', 0)
    expect(trigger.status).toBe('requested')
    expect(second.stdin.destroyed).toBe(false)
    trigger.stop()
  })

  it('keeps failure visible during refreshes until the user switches away and back', () => {
    const first = helper()
    const second = helper()
    const trigger = new MacosAmphetamineTrigger(
      vi.fn(),
      vi.fn(() => second).mockReturnValueOnce(first)
    )
    trigger.start()
    first.emit('error', new Error('ENOENT'))
    trigger.start()
    expect(trigger.status).toBe('unavailable')
    trigger.stop()
    trigger.start()
    expect(trigger.status).toBe('starting')
    second.emit('spawn')
    expect(trigger.status).toBe('requested')
    second.emit('exit', 1)
    expect(trigger.status).toBe('unavailable')
  })
})
