import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const statsApi = {
  getSummary: (): Promise<{
    totalAgentsSpawned: number
    totalPRsCreated: number
    totalAgentTimeMs: number
    firstEventAt: number | null
  }> => ipcRenderer.invoke('stats:summary'),
  getDailyActivity: () => ipcRenderer.invoke('stats:dailyActivity'),
  importDailyActivity: () => ipcRenderer.invoke('stats:importDailyActivity'),
  getProjectActivity: () => ipcRenderer.invoke('stats:projectActivity')
} satisfies PreloadApi['stats']
