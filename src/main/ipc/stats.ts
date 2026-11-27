import { ipcMain } from 'electron'
import type { StatsCollector } from '../stats/collector'
import type { Store } from '../persistence/loading-store/store'
import { startHostDailyActivityImport } from '../stats/daily-activity-import-host'

export function registerStatsHandlers(stats: StatsCollector, store: Store): void {
  ipcMain.handle('stats:summary', () => {
    return stats.getSummary()
  })
  ipcMain.handle('stats:projectActivity', () => {
    return stats.getProjectActivity()
  })
  ipcMain.handle('stats:dailyActivity', () => stats.getDailyActivity())
  ipcMain.handle('stats:importDailyActivity', () => startHostDailyActivityImport(stats, store))
}
