import { backendUsageTransport } from '../../usage/backend-port-client'
import { createUsageProviderApi } from '../../usage/usage-provider-api'
import type { PreloadApi } from '../../api-types'

export const openCodeUsageApi = {
  ...createUsageProviderApi(backendUsageTransport, 'openCodeUsage'),
  setOpenCodeMonthlyCap: (args: { capUsd: number }) =>
    backendUsageTransport.invoke('openCodeUsage:setOpenCodeMonthlyCap', args).then(() => undefined)
} satisfies PreloadApi['openCodeUsage']
