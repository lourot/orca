// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SavedAccountRenameButton } from './SavedAccountRenameButton'

const rename = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/runtime/runtime-provider-accounts-client', () => ({
  renameSavedProviderAccount: rename
}))

afterEach(() => {
  cleanup()
  rename.mockClear()
})

it('renames the intended same-email seat on its owner and clears the alias with a blank name', async () => {
  const owner = { kind: 'environment', environmentId: 'account-host' } as const
  render(
    <>
      <SavedAccountRenameButton
        owner={owner}
        provider="claude"
        account={{ id: 'team', displayName: 'Team' }}
        identity="Team organization · seat@example.test"
      />
      <SavedAccountRenameButton
        owner={owner}
        provider="claude"
        account={{ id: 'enterprise', displayName: 'Enterprise' }}
        identity="Enterprise organization · seat@example.test"
      />
    </>
  )
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Rename Enterprise' })))
  const input = screen.getByRole('textbox', { name: 'Display name' })
  expect(input).toHaveProperty('value', 'Enterprise')
  fireEvent.change(input, { target: { value: '' } })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save' })))
  expect(rename).toHaveBeenCalledExactlyOnceWith(owner, 'claude', {
    accountId: 'enterprise',
    displayName: ''
  })
  expect(screen.queryByRole('dialog')).toBeNull()
})
