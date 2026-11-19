import { describe, expect, it, vi } from 'vitest'
import type { Worktree } from '../../../shared/worktree/types'
import type { TagWritePlan } from '@/components/sidebar/workspace-tag-writes'

const { enqueueTagWrite } = vi.hoisted(() => ({
  enqueueTagWrite: vi.fn(
    async (_plan: (workspaces: Worktree[]) => TagWritePlan, _options?: { quiet?: boolean }) => {}
  )
}))
vi.mock('@/components/sidebar/workspace-tag-writes', () => ({ enqueueTagWrite }))

import { addWorkspaceTags } from './workspace-tag-additions'

function workspace(tags?: string[]): Worktree {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the planner reads only id and tags.
  return { id: 'repo-1::/wt', tags } as Worktree
}

describe('addWorkspaceTags', () => {
  it.each([
    {
      name: 'adds missing tags next to existing ones',
      current: ['billing'],
      add: ['automation', 'Billing'],
      expected: ['billing', 'automation']
    },
    {
      name: 'writes nothing when every tag is present',
      current: ['Automation'],
      add: ['automation'],
      expected: null
    },
    {
      name: 'adds to an untagged workspace',
      current: undefined,
      add: ['billing'],
      expected: ['billing']
    }
  ])('$name', async ({ current, add, expected }) => {
    enqueueTagWrite.mockClear()
    await addWorkspaceTags(workspace(), add)
    const { updates } = enqueueTagWrite.mock.calls[0]![0]([workspace(current)])
    expect(updates.map((update) => update.tags)).toEqual(expected === null ? [] : [expected])
  })

  it('does not queue a write for an empty list', async () => {
    enqueueTagWrite.mockClear()
    await addWorkspaceTags(workspace(['billing']), [])
    expect(enqueueTagWrite).not.toHaveBeenCalled()
  })
})
