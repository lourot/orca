// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { groupBrowserHistoryRowsByDay } from '../browser-pane/history/browser-history-view-rows'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'
import { LocalFilesSection } from './BrowserTabsPageSections'

const NOW = new Date(2026, 10, 20, 15, 0).getTime()

function file(path: string, lastVisitedAt: number): BrowserAddressBarSuggestion {
  const url = `file://${path}`
  return {
    url,
    normalizedUrl: url,
    title: 'Dashboard',
    subtitle: url,
    lastVisitedAt,
    visitCount: 1,
    isSearch: false
  }
}

describe('LocalFilesSection', () => {
  it('unfolds only the files the fold row does not already show', async () => {
    const user = userEvent.setup()
    const rows = [file('/a/newest.html', NOW - 1000), file('/b/older.html', NOW - 2000)]
    render(
      <TooltipProvider>
        <LocalFilesSection
          days={groupBrowserHistoryRowsByDay(rows)}
          count={rows.length}
          now={NOW}
          isOpen={() => false}
          location={(row) => ({
            path: row.url.slice('file://'.length),
            workspace: {
              name: row.url.includes('/a/') ? 'newest' : 'older',
              colorTag: row.url.includes('/a/') ? '#ef4444' : '#3b82f6'
            }
          })}
          onOpen={() => {}}
          onRemove={() => {}}
        />
      </TooltipProvider>
    )

    expect(screen.getByRole('button', { name: /Dashboard/ }).textContent).toContain(
      'Group color #ef4444'
    )
    await user.click(screen.getByRole('button', { name: 'Show 1 more' }))
    expect(screen.getByRole('button', { name: /older/ }).textContent).toContain(
      'Group color #3b82f6'
    )
    expect(screen.getAllByText('/a/newest.html')).toHaveLength(1)
    expect(screen.getAllByText('/b/older.html')).toHaveLength(1)
  })
})
