import { backendUsageTransport } from '../../usage/backend-port-client'
import { createUsageProviderApi } from '../../usage/usage-provider-api'
import type { PreloadApi } from '../../api-types'
import type { CodexLocalCreditEstimate } from '../../../shared/agent-usage/analytics/codex-usage-types'

export const codexUsageApi = {
  ...createUsageProviderApi(backendUsageTransport, 'codexUsage'),
  getCurrentMonthCreditEstimate: () =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: The usage service returns the codex store's estimate; the port boundary erases its type.
    backendUsageTransport.invoke(
      'codexUsage:getCurrentMonthCreditEstimate'
    ) as Promise<CodexLocalCreditEstimate | null>
} satisfies PreloadApi['codexUsage']
