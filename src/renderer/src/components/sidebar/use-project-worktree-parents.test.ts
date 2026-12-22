// @vitest-environment happy-dom

import { getProjectSectionCatalogFromState } from '@/runtime/sync-runtime-graph/project-section-catalog'
import { ProjectSectionCatalogSchema } from '../../../../shared/sidebar-list/catalog/project-section-catalog-schema'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { repo, worktree } from './worktree-list/grouping/worktree-list-groups-test-fixtures'
import { useProjectWorktreeParents } from './use-project-worktree-parents'

const host = vi.hoisted(() => ({
  defaultBaseRef: 'first',
  refresh: () => {},
  stop: vi.fn(),
  read: vi.fn()
}))
vi.mock('@/lib/window-activity/window-visibility-timeout-poller', () => ({
  installWindowVisibilityTimeoutPoller: ({ run }: { run: () => void }) => {
    host.refresh = run
    run()
    return host.stop
  }
}))
vi.mock('@/runtime/source-control/references/runtime-repo-client', () => ({
  watchRuntimeRepoBaseRefDefault: (
    _hostId: string,
    repoId: string,
    callbacks: {
      onResult: (result: { defaultBaseRef: string; remoteCount: number }) => void
    }
  ) => {
    host.read(repoId)
    callbacks.onResult({ defaultBaseRef: host.defaultBaseRef, remoteCount: 0 })
    return () => {}
  },
  searchRuntimeRepoBaseRefDetails: async () => []
}))

describe('project default refresh', () => {
  it('reparents after a successful default changes without remounting or losing the host boundary', async () => {
    const child = { ...worktree, id: 'child', branch: 'refs/heads/child' }
    const first = { ...worktree, id: 'first', branch: 'refs/heads/first', isMainWorktree: true }
    const second = { ...worktree, id: 'second', branch: 'refs/heads/second', isMainWorktree: true }
    const args = {
      groupBy: 'repo' as const,
      repos: [repo],
      allWorktrees: [child, first, second],
      worktreeLineageById: {},
      projectGrouping: { projects: [], projectHostSetups: [] },
      defaultHostId: 'local' as const
    }
    const readPhoneParent = () =>
      ProjectSectionCatalogSchema.parse(
        getProjectSectionCatalogFromState({
          repos: args.repos,
          projects: [],
          projectHostSetups: [],
          projectOrderBy: 'manual',
          projectGroups: []
        })
      ).displayParents?.find((edge) => edge.child === 'local|child')?.parent
    const hook = renderHook(() => useProjectWorktreeParents(args))
    try {
      await waitFor(() => expect(hook.result.current?.get('|child')?.id).toBe('first'))
      expect(readPhoneParent()).toBe('first')
      host.defaultBaseRef = 'second'
      await act(async () => host.refresh())
      await waitFor(() => expect(hook.result.current?.get('|child')?.id).toBe('second'))
      expect(readPhoneParent()).toBe('second')
    } finally {
      hook.unmount()
    }
    expect(host.stop).toHaveBeenCalledOnce()
  })
})
