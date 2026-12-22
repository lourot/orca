import { defineMethod } from '../../core'

export const STATS_METHODS = [
  defineMethod({
    name: 'stats.summary',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => {
      return runtime.getStatsSummary() ?? {}
    }
  }),
  defineMethod({
    name: 'stats.dailyActivity',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.getDailyAgentActivity()
  }),
  defineMethod({
    name: 'stats.importDailyActivity',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.startDailyAgentActivityImport()
  })
]
