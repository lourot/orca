// @vitest-environment happy-dom

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { TitleFoldRow } from './BrowserTabsPageRowParts'

describe('TitleFoldRow', () => {
  it('opens the most recent row on click and lists the others only from the chevron', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    render(
      <TooltipProvider>
        <ul>
          <TitleFoldRow
            icon={null}
            title="Coverage report"
            detail="main"
            moreCount={1}
            onOpen={onOpen}
          >
            <li>fix-login</li>
          </TitleFoldRow>
        </ul>
      </TooltipProvider>
    )

    await user.click(screen.getByRole('button', { name: /Coverage report/ }))
    expect(onOpen).toHaveBeenCalledOnce()
    expect(screen.queryByText('fix-login')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Show 1 more' }))
    expect(screen.getByText('fix-login')).not.toBeNull()
  })
})
