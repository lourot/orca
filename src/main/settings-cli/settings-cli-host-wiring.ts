import { mainProcessState as state } from '../startup/main-process-state'
import { configureSettingsCliHost } from './settings-cli-host'

/** Kept out of the RPC method graph: the settings write path pulls in Electron-only assets. */
export function wireSettingsCliHost(): void {
  configureSettingsCliHost({
    getSettings: () => state.store?.getSettings() ?? null,
    applyUpdate: async (update) => {
      const store = state.store
      if (!store) {
        throw new Error('Settings are not available on this host.')
      }
      const { applySettingsUpdate } = await import('../ipc/settings/apply-settings-update')
      return applySettingsUpdate(store, state.agentAwakeService ?? undefined, update, {})
    }
  })
}
