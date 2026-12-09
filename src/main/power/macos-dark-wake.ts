import { runProcess } from '@orca/process-host'

const PMSET_TIMEOUT_MS = 2_000

/**
 * Whether `pmset -g systemstate` output describes a DarkWake: a Power Nap or maintenance wake
 * runs the CPU and network with the lid closed but has no graphics capability, and sleeps again
 * within seconds. A full wake lists `Graphics` even while the display is asleep.
 */
export function isDarkWakeSystemState(stdout: string): boolean {
  const capabilities = stdout
    .split('\n')
    .find((line) => line.startsWith('Current System Capabilities are:'))
  return capabilities !== undefined && !/\bGraphics\b/.test(capabilities)
}

/** Whether `pmset -g ps` output says the Mac runs on its battery. */
export function isOnBatteryPowerSource(stdout: string): boolean {
  return stdout.includes("Now drawing from 'Battery Power'")
}

async function readPmset(setting: 'systemstate' | 'ps'): Promise<string | null> {
  try {
    const result = await runProcess({
      program: '/usr/bin/pmset',
      args: ['-g', setting],
      timeoutMs: PMSET_TIMEOUT_MS
    })
    return result.code === 0 ? result.stdout : null
  } catch {
    return null
  }
}

/**
 * True while this Mac is in a DarkWake on battery, where macOS sleeps again within seconds
 * whatever Orca's keep-awake asks: `caffeinate -s` holds the system awake only on AC, so a
 * DarkWake on AC can still run an agent. Electron's `resume` cannot tell: Chromium emits it on
 * every system power-on, dark or full. False elsewhere and whenever pmset cannot answer.
 */
export async function isMacDarkWakeOnBattery(): Promise<boolean> {
  if (process.platform !== 'darwin') {
    return false
  }
  const systemState = await readPmset('systemstate')
  if (systemState === null || !isDarkWakeSystemState(systemState)) {
    return false
  }
  const powerSource = await readPmset('ps')
  return powerSource !== null && isOnBatteryPowerSource(powerSource)
}
