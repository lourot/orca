import type { GlobalSettings } from '../../shared/settings/global-settings-types'

type SettingsCliHostDeps = {
  /** Null until the profile store is open. */
  getSettings: () => GlobalSettings | null
  /** The window's own `settings:set` write, with no origin so every window gets `settings:changed`. */
  applyUpdate: (update: Partial<GlobalSettings>) => Promise<unknown>
}

let deps: SettingsCliHostDeps | null = null

/** Startup wires this, desktop and `orca serve` alike; a host that never does has no settings to serve. */
export function configureSettingsCliHost(next: SettingsCliHostDeps): void {
  deps = next
}

export function readHostSettings(): GlobalSettings {
  const settings = deps?.getSettings() ?? null
  if (!settings) {
    throw new Error('Settings are not available on this host.')
  }
  return settings
}

export async function applyHostSettingsUpdate(update: Partial<GlobalSettings>): Promise<void> {
  if (!deps) {
    throw new Error('Settings are not available on this host.')
  }
  await deps.applyUpdate(update)
}
