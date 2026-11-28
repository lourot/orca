// @vitest-environment happy-dom

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { StatusBarUsageMode } from '../../../../shared/status-bar-usage-mode'
import type { UsagePercentageDisplay } from '../../../../shared/usage-percentage-display'
import type * as DropdownMenuModule from '@/components/ui/dropdown-menu'

const preferences = vi.hoisted<{
  display: UsagePercentageDisplay
  mode: StatusBarUsageMode
  usageTightestOnly: boolean
}>(() => ({
  display: 'remaining',
  mode: 'verbose',
  usageTightestOnly: false
}))

vi.mock('./use-status-bar-controller', () => ({
  useStatusBarController: () => ({
    anyVisible: true,
    hasVisibleUsageMeters: true,
    isEmptyUsageState: false,
    rosterProviders: [],
    collapsedUsageProviders: [],
    statusBarUsageMode: preferences.mode,
    usagePercentageDisplay: preferences.display,
    usageTightestOnly: preferences.usageTightestOnly,
    usageMenuFocusHandoff: {},
    handleRefresh: () => {},
    openCodeMonthlyCost: {
      status: 'ok',
      month: '2026-11',
      estimatedCostUsd: 75,
      monthlyCapUsd: 300,
      usedPercent: 25,
      updatedAt: 0,
      error: null
    }
  })
}))
vi.mock('./CaffeinateStatusSegment', () => ({ CaffeinateStatusSegment: () => null }))
vi.mock('./RemoteServerUpdateStatusSegment', () => ({
  RemoteServerUpdateStatusSegment: () => null
}))
vi.mock('./SkillUpdateStatusSegment', () => ({ SkillUpdateStatusSegment: () => null }))
vi.mock('./NativeChatResumeStatusSegment', () => ({ NativeChatResumeStatusSegment: () => null }))
vi.mock('./UpdateStatusSegment', () => ({ UpdateStatusSegment: () => null }))
vi.mock('./StatusBarVisibilityMenu', () => ({ StatusBarVisibilityMenu: () => null }))
vi.mock('@/components/ui/dropdown-menu', async (importOriginal) => ({
  ...(await importOriginal<typeof DropdownMenuModule>()),
  DropdownMenuItem: ({ children }: React.PropsWithChildren) => <div>{children}</div>
}))

import { TooltipProvider } from '@/components/ui/tooltip'
import { DropdownMenu } from '@/components/ui/dropdown-menu'
import { StatusBarSurface } from './StatusBarSurface'
import { UsageRosterPanel } from './UsageRosterPanel'

describe('OpenCode usage preference propagation', () => {
  it.each([
    ['used', 'verbose', false, '25'],
    ['remaining', 'verbose', false, '75'],
    ['remaining', 'compact', false, null],
    ['remaining', 'verbose', true, null]
  ] as const)(
    'passes %s/%s and tightest=%s from the real footer',
    (display, mode, tightest, expected) => {
      preferences.display = display
      preferences.mode = mode
      preferences.usageTightestOnly = tightest
      const container = document.createElement('div')
      container.innerHTML = renderToStaticMarkup(
        <TooltipProvider>
          <StatusBarSurface floatingTerminalOpen={false} />
        </TooltipProvider>
      )
      expect(container.textContent).toContain('~$75.00 / $300.00')
      const progress = container.querySelector('[role="progressbar"]')
      expect(progress?.getAttribute('aria-valuenow') ?? null).toBe(expected)
    }
  )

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
            openCodeMonthlyCost={{
              status: 'ok',
              month: '2026-11',
              estimatedCostUsd: 75,
              monthlyCapUsd: 300,
              usedPercent: 25,
              updatedAt: 0,
              error: null
            }}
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
