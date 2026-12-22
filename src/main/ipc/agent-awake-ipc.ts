import { BrowserWindow, ipcMain } from 'electron'
import type { Store } from '../persistence/loading-store/store'
import type { AgentAwakeService } from '../power/agent-awake-service'
import { normalizeComputerAwakeMode } from '../../shared/app-lifecycle/computer-awake-mode'

const AWAKE_SETTING_KEYS = ['keepScreenOn', 'computerAwakeMode', 'keepComputerAwakeWhileAgentsRun']

/** Keep computer awake's IPC, and its sync from committed settings to the service. */
export function registerAgentAwakeIpc(store: Store, agentAwakeService?: AgentAwakeService): void {
  ipcMain.handle(
    'agentAwake:getStatus',
    () => agentAwakeService?.getStatus() ?? { mode: 'off', active: false }
  )
  ipcMain.handle('agentAwake:needsScreenOn', () => agentAwakeService?.needsScreenOn() ?? false)
  agentAwakeService?.subscribe?.((status) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send('agentAwake:changed', status)
      }
    }
  })
  // Applied from the committed change, so a set handler resuming after its proxy wait cannot apply a stale value.
  store.onSettingsChanged((updates, settings) => {
    if (!AWAKE_SETTING_KEYS.some((key) => key in updates)) {
      return
    }
    agentAwakeService?.applySettings({
      keepScreenOn: settings.keepScreenOn === true,
      mode: normalizeComputerAwakeMode(
        settings.computerAwakeMode,
        settings.keepComputerAwakeWhileAgentsRun
      )
    })
  })
}
