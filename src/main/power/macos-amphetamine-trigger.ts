import { dirname, join } from 'node:path'
import type { Writable } from 'node:stream'
import { spawnProcess } from '@orca/process-host'

type TriggerProcess = {
  stdin: Writable | null
  once(event: 'error' | 'exit' | 'spawn', listener: () => void): void
}
type TriggerStatus = 'starting' | 'requested' | 'unavailable'

/** Amphetamine watches this process. Only Amphetamine knows whether the trigger fired. */
export class MacosAmphetamineTrigger {
  private child: TriggerProcess | undefined
  private state: TriggerStatus | undefined

  constructor(
    private readonly onChange: () => void,
    private readonly launch: () => TriggerProcess = () =>
      spawnProcess({
        program: join(dirname(process.execPath), 'orca-awake'),
        stdio: ['pipe', 'ignore', 'ignore']
      })
  ) {}

  get status(): TriggerStatus | undefined {
    return this.state
  }

  start(): void {
    // A failed launch requires an explicit mode change before retrying.
    if (this.state) {
      return
    }
    this.state = 'starting'
    let child: TriggerProcess
    try {
      child = this.launch()
    } catch (error) {
      this.state = 'unavailable'
      console.warn('[agent-awake] Could not launch orca-awake', error)
      return
    }
    this.child = child
    const failed = (): void => {
      if (this.child === child) {
        this.child = undefined
        child.stdin?.destroy()
        this.state = 'unavailable'
        this.onChange()
      }
    }
    child.once('error', failed)
    child.once('exit', failed)
    child.stdin?.once('error', failed)
    child.once('spawn', () => {
      if (this.child === child) {
        this.state = 'requested'
        this.onChange()
      }
    })
  }

  stop(): void {
    const child = this.child
    this.child = undefined
    this.state = undefined
    child?.stdin?.destroy()
  }
}
