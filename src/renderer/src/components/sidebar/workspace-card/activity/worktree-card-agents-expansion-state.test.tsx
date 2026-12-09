// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearWorktreeAgentExpansionStateForTests,
  expandWorktreeAgentLists,
  pruneWorktreeAgentExpansions,
  readExpansionState,
  useWorktreeAgentExpansionState
} from './worktree-card-agents-expansion-state'

afterEach(clearWorktreeAgentExpansionStateForTests)

describe('bulk agent expansion', () => {
  it('updates mounted consumers, survives remount and permits manual collapse', () => {
    const first = renderHook(() => useWorktreeAgentExpansionState('workspace'))
    act(() =>
      expandWorktreeAgentLists(
        new Map([
          [
            'workspace',
            {
              compactRootListExpanded: true,
              expandedLineageParents: new Set(['parent']),
              expandedIdleChildGroups: new Set(['parent'])
            }
          ]
        ])
      )
    )
    expect(first.result.current.compactRootListExpanded).toBe(true)
    expect([...first.result.current.expandedLineageParents]).toEqual(['parent'])
    first.unmount()
    const second = renderHook(() => useWorktreeAgentExpansionState('workspace'))
    expect(second.result.current.compactRootListExpanded).toBe(true)
    act(() => second.result.current.toggleCompactRootList())
    expect(second.result.current.compactRootListExpanded).toBe(false)
    act(() => second.result.current.toggleIdleChildGroup('parent'))
    expect([...second.result.current.expandedIdleChildGroups]).toEqual([])
    second.unmount()
  })

  it('keeps every target open beyond the ordinary cache limit and releases removed workspaces', () => {
    expandWorktreeAgentLists(
      new Map(
        Array.from({ length: 513 }, (_, index) => [
          `workspace-${index}`,
          {
            compactRootListExpanded: true,
            expandedLineageParents: new Set<string>(),
            expandedIdleChildGroups: new Set<string>()
          }
        ])
      )
    )
    expect(readExpansionState('workspace-0').compactRootListExpanded).toBe(true)
    expect(readExpansionState('workspace-512').compactRootListExpanded).toBe(true)
    pruneWorktreeAgentExpansions(new Set(['workspace-512']))
    expect(readExpansionState('workspace-0').compactRootListExpanded).toBe(false)
    expect(readExpansionState('workspace-512').compactRootListExpanded).toBe(true)
  })
})
