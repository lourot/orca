// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearWorktreeAgentExpansionStateForTests,
  expandWorktreeAgentLists,
  pruneWorktreeAgentExpansions,
  readWorktreeAgentExpansionState,
  useWorktreeAgentExpansionState,
  worktreeAgentExpansionKey
} from './worktree-card-agents-expansion-state'

afterEach(clearWorktreeAgentExpansionStateForTests)

describe('bulk agent expansion', () => {
  it('updates mounted consumers, survives remount and permits manual collapse', () => {
    const first = renderHook(() => useWorktreeAgentExpansionState('workspace', undefined))
    act(() =>
      expandWorktreeAgentLists(
        new Map([
          [
            worktreeAgentExpansionKey('workspace', undefined),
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
    const second = renderHook(() => useWorktreeAgentExpansionState('workspace', undefined))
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
          worktreeAgentExpansionKey(`workspace-${index}`, undefined),
          {
            compactRootListExpanded: true,
            expandedLineageParents: new Set<string>(),
            expandedIdleChildGroups: new Set<string>()
          }
        ])
      )
    )
    expect(readWorktreeAgentExpansionState('workspace-0', undefined).compactRootListExpanded).toBe(
      true
    )
    expect(
      readWorktreeAgentExpansionState('workspace-512', undefined).compactRootListExpanded
    ).toBe(true)
    pruneWorktreeAgentExpansions(new Set(['workspace-512']))
    expect(readWorktreeAgentExpansionState('workspace-0', undefined).compactRootListExpanded).toBe(
      false
    )
    expect(
      readWorktreeAgentExpansionState('workspace-512', undefined).compactRootListExpanded
    ).toBe(true)
  })
})
