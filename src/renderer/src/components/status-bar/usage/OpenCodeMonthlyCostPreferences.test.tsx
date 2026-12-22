// @vitest-environment happy-dom

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { StatusBarUsageMode } from '../../../../../shared/status-bar/status-bar-usage-mode'
import type { UsagePercentageDisplay } from '../../../../../shared/agent-usage/display/usage-percentage-display'
import type { OpenCodeMonthlyCost } from '../../../../../shared/agent-usage/analytics/opencode-usage-types'
import type * as DropdownMenuModule from '@/components/ui/dropdown-menu'

// Why: the roster renders outside an open menu here, where Radix items refuse to mount.
vi.mock('@/components/ui/dropdown-menu', async (importOriginal) => ({
  ...(await importOriginal<typeof DropdownMenuModule>()),
  DropdownMenuItem: ({ children }: React.PropsWithChildren) => <div>{children}</div>
}))

import { TooltipProvider } from '@/components/ui/tooltip'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import { StatusBarUsageArea } from '../StatusBarUsageArea'
import type { StatusBarController } from '../composition/use-status-bar-controller'
import { UsageRosterPanel } from './UsageRosterPanel'

const monthlyCost: OpenCodeMonthlyCost = {
  status: 'ok',
  month: '2026-11',
  estimatedCostUsd: 75,
  monthlyCapUsd: 300,
  usedPercent: 25,
  updatedAt: 0,
  error: null
}

function controller(
  display: UsagePercentageDisplay,
  mode: StatusBarUsageMode
): StatusBarController {
  return {
    anyFetching: false,
    anyVisible: true,
    hasVisibleUsageMeters: true,
    isEmptyUsageState: false,
    showEmptyUsageCta: false,
    rosterProviders: [],
    remoteOwner: null,
    statusBarUsageMode: mode,
    usagePercentageDisplay: display,
    usageMenuOpen: false,
    usageMenuFocusHandoff: { onPointerDownOutside: () => {}, onCloseAutoFocus: () => {} },
    handleRefresh: async () => {},
    handleUsageMenuOpenChange: () => {},
    openCodeMonthlyCost: monthlyCost
  } as unknown as StatusBarController
}

describe('OpenCode usage preference propagation', () => {
  it.each([
    ['used', 'verbose', '25'],
    ['remaining', 'verbose', '75'],
    ['remaining', 'compact', null]
  ] as const)('passes %s/%s from the real footer', (display, mode, expected) => {
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(
      <TooltipProvider>
        <StatusBarUsageArea controller={controller(display, mode)} />
      </TooltipProvider>
    )
    expect(container.textContent).toContain('~$75.00 / $300.00')
    const progress = container.querySelector('[role="progressbar"]')
    expect(progress?.getAttribute('aria-valuenow') ?? null).toBe(expected)
  })

  it.each([
    ['used', 'verbose', '25'],
    ['remaining', 'verbose', '75'],
    ['remaining', 'compact', null]
  ] as const)('passes %s/%s from the real roster', (display, mode, expected) => {
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(
      <TooltipProvider>
        <DropdownMenu>
          <UsageRosterPanel
            providers={[]}
            display={display}
            statusBarUsageMode={mode}
            onStatusBarUsageModeChange={() => {}}
            isRefreshing={false}
            onRefresh={() => {}}
            onOpenProvider={() => {}}
            onSignIn={() => {}}
            canSignIn={() => false}
            onManageAccounts={() => {}}
            onUsageDetails={() => {}}
            openCodeMonthlyCost={monthlyCost}
          />
        </DropdownMenu>
      </TooltipProvider>
    )
    expect(container.textContent).toContain('~$75.00 / $300.00')
    const progress = container.querySelector('[role="progressbar"]')
    expect(progress?.getAttribute('aria-valuenow') ?? null).toBe(expected)
    expect(container.textContent).toContain(display === 'remaining' ? '75% left' : '25% used')
  })
})
