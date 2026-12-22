import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createWorktreeCopiedPaths: vi.fn(),
  createWorktreeLinkedPaths: vi.fn(),
  createWorktreeSharedPaths: vi.fn(),
  resolveWorktreeIncludePaths: vi.fn(async () => []),
  resolveWorktreeSharedDirectories: vi.fn(async () => [])
}))

vi.mock('../../../ipc/worktree-symlinks', () => ({
  createWorktreeCopiedPaths: mocks.createWorktreeCopiedPaths,
  createWorktreeLinkedPaths: mocks.createWorktreeLinkedPaths,
  createWorktreeSharedPaths: mocks.createWorktreeSharedPaths
}))
vi.mock('../../../git/worktrees/content-paths/worktree-include-file', () => ({
  resolveWorktreeIncludePaths: mocks.resolveWorktreeIncludePaths
}))
vi.mock('../../../git/worktrees/content-paths/worktree-shared-directories', () => ({
  resolveWorktreeSharedDirectories: mocks.resolveWorktreeSharedDirectories
}))

import { materializeRuntimeLocalWorktree } from './runtime-local-worktree-materialization'
import { createWorktreeCreateTimingRecorder } from '../../../workspaces/creation/worktree-create-timing'
import type { HostWorktreeTarget } from '../../../../shared/worktree/host-qualified-identity'

describe('materializeRuntimeLocalWorktree', () => {
  it('gives the new worktree its primary checkout tags plus the requested ones', async () => {
    const store = {
      getProjectHostSetups: () => [],
      getWorktreeMetaForHost: vi.fn((worktreeId: string) =>
        worktreeId === 'repo-1::/repo' ? { tags: ['billing', 'automation'] } : undefined
      ),
      setWorktreeMeta: vi.fn((_target: HostWorktreeTarget, updates) => ({
        ...updates,
        hostId: 'local'
      }))
    }

    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: materialization reads only the fields faked here.
    await materializeRuntimeLocalWorktree({
      request: { tags: ['urgent'] },
      repo: { id: 'repo-1', path: '/repo', displayName: 'Repo', badgeColor: '#000000', addedAt: 1 },
      store,
      settings: { workspaceDir: '/worktrees', nestWorkspaces: true },
      created: {
        path: '/worktrees/app',
        head: 'abc123',
        branch: 'feature/app',
        isBare: false,
        isMainWorktree: false
      },
      remoteTrackingBase: null,
      sparseDirectories: [],
      checkoutExistingBranch: false,
      baseBranch: 'main',
      branchName: 'feature/app',
      effectiveRequestedName: 'app',
      effectiveSanitizedName: 'app',
      localWorktreeGitOptions: {},
      onMetadataPersisted: () => null,
      timing: createWorktreeCreateTimingRecorder()
    } as never)

    expect(store.setWorktreeMeta.mock.calls[0]?.[1]).toMatchObject({ tags: ['billing', 'urgent'] })
  })
})
