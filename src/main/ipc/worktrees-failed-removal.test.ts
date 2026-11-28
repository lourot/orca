import type * as WorktreeScanCacheModule from '../git/worktrees/catalog/worktree-scan-cache'
// Mocked desktop removal failures; runtime-failed-local-worktree-removal.test.ts covers real Git and filesystem behavior.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listWorktreesMock, removeWorktreeMock } from './worktrees-test-module-mocks'
import { handlers, setupWorktreeHandlers } from './worktrees-test-harness'
import { mockKnownFeatureWorktree } from './worktrees-test-fixtures'
import type { RemoveWorktreeResult } from '../../shared/worktree/create-types'
import type { DetectedWorktree, DetectedWorktreeListResult } from '../../shared/worktree/types'
import {
  deleteBranchOfUnregisteredWorktree,
  finishUnregisteredWorktreeRemoval
} from '../git/worktrees/removal/worktree-removal'
import { worktreeCheckoutExists } from '../workspaces/removal/worktree-removal-table'
import type * as WorktreeRemovalModule from '../git/worktrees/removal/worktree-removal'
import type * as WorktreeRemovalTable from '../workspaces/removal/worktree-removal-table'
import type * as WorktreeRemovalLeftover from '../workspaces/removal/worktree-removal-leftover'
import type * as LocalWorktreeFilesystem from '../workspaces/removal/local-worktree-filesystem'
import {
  _resetPendingWorktreeRemovalsForTests,
  _settlePendingWorktreeRemovalsForTests,
  startBackgroundWorktreeRemoval
} from '../workspaces/removal/worktree-background-removal'

vi.mock('../git/worktrees/catalog/worktree-scan-cache', async (importOriginal) => {
  return {
    ...(await importOriginal<typeof WorktreeScanCacheModule>()),
    listWorktrees: (await import('./worktrees-test-module-mocks')).listWorktreesMock,
    listWorktreesSharedStrictAllowingTrueEmpty: (await import('./worktrees-test-module-mocks'))
      .listWorktreesMock,
    listWorktreesSharedStrict: (await import('./worktrees-test-module-mocks')).listWorktreesMock
  }
})

vi.mock('electron', async () =>
  (await import('./worktrees-test-module-mocks')).electronModuleMock()
)
vi.mock('../../shared/git/worktrees/git-worktree-porcelain-parser', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  parseWorktreeList: (await import('./worktrees-test-module-mocks')).parseWorktreeListMock
}))

vi.mock('../git/worktrees/removal/worktree-removal-preflight', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  assertWorktreeCleanForRemoval: (await import('./worktrees-test-module-mocks'))
    .assertWorktreeCleanForRemovalMock
}))

vi.mock('../git/worktrees/creation/worktree-add', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  addWorktree: (await import('./worktrees-test-module-mocks')).addWorktreeMock
}))

vi.mock('../git/worktrees/creation/worktree-sparse-add', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  addSparseWorktree: (await import('./worktrees-test-module-mocks')).addSparseWorktreeMock
}))

vi.mock('../git/worktrees/removal/worktree-branch-removal', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  forceDeleteLocalBranch: (await import('./worktrees-test-module-mocks')).forceDeleteLocalBranchMock
}))
vi.mock('../git/worktrees/catalog/worktree-listing', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  listWorktreesStrict: (await import('./worktrees-test-module-mocks')).listWorktreesMock,
  describeCreatedWorktree: (await import('./worktrees-test-module-mocks'))
    .describeCreatedWorktreeMock
}))
const { getWorktreeRunnerMocks } = vi.hoisted(() => {
  function createWorktreeRunnerMocks() {
    return (async () => (await import('./worktrees-test-module-mocks')).gitRunnerModuleMock())()
  }
  let runner: ReturnType<typeof createWorktreeRunnerMocks> | undefined
  return { getWorktreeRunnerMocks: () => (runner ??= createWorktreeRunnerMocks()) }
})

vi.mock('../git/command-runner/git-exec-file', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  gitExecFileAsync: (await getWorktreeRunnerMocks()).gitExecFileAsync
}))

vi.mock('../git/command-runner/git-exec-file-sync', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  gitExecFileSync: (await getWorktreeRunnerMocks()).gitExecFileSync
}))
vi.mock('../git/repo', async () =>
  (await import('./worktrees-test-module-mocks')).gitRepoModuleMock()
)

vi.mock('../git/repo-default-base-ref', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getBaseRefDefault: (await import('./worktrees-test-module-mocks')).getBaseRefDefaultMock
}))
vi.mock('../git/git-username', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveLocalGitUsername: (await import('./worktrees-test-module-mocks'))
    .resolveLocalGitUsernameMock
}))
vi.mock('../github/client', async () =>
  (await import('./worktrees-test-module-mocks')).githubClientModuleMock()
)
vi.mock('../source-control/hosted-review', async () =>
  (await import('./worktrees-test-module-mocks')).hostedReviewModuleMock()
)
vi.mock('./worktree-symlinks', async () =>
  (await import('./worktrees-test-module-mocks')).worktreeSymlinksModuleMock()
)

vi.mock('../git/worktrees/content-paths/worktree-symlink-detection', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  findExistingWorktreeSymlinkPaths: (await import('./worktrees-test-module-mocks'))
    .findExistingWorktreeSymlinkPathsMock
}))
vi.mock('../workspace-hooks/hooks', async () =>
  (await import('./worktrees-test-module-mocks')).hooksModuleMock()
)
vi.mock('../workspace-hooks/setup-runner-script-text', async (importOriginal) =>
  (await import('./worktrees-test-module-mocks')).setupRunnerScriptTextModuleMock(
    await importOriginal<Record<string, unknown>>()
  )
)
vi.mock('../workspace-hooks/worktree-runner-script', async (importOriginal) =>
  (await import('./worktrees-test-module-mocks')).worktreeRunnerScriptModuleMock(
    await importOriginal<Record<string, unknown>>()
  )
)
vi.mock('../workspace-hooks/effective-hook-config', async (importOriginal) =>
  (await import('./worktrees-test-module-mocks')).effectiveHookConfigModuleMock(
    await importOriginal<Record<string, unknown>>()
  )
)
vi.mock('../workspace-hooks/setup-hook-env-vars', async (importOriginal) =>
  (await import('./worktrees-test-module-mocks')).setupHookEnvVarsModuleMock(
    await importOriginal<Record<string, unknown>>()
  )
)
vi.mock('./worktree-logic', async (importOriginal) =>
  (await import('./worktrees-test-module-mocks')).worktreeLogicModuleMock(
    await importOriginal<Record<string, unknown>>()
  )
)
vi.mock('../pty/history/terminal-history-deletion', async () =>
  (await import('./worktrees-test-module-mocks')).terminalHistoryDeletionModuleMock()
)
vi.mock('../ports/advertised-url-watcher', async () =>
  (await import('./worktrees-test-module-mocks')).advertisedUrlWatcherModuleMock()
)
vi.mock('../workspaces/cleanup/workspace-cleanup-scan-snapshot', async () =>
  (await import('./worktrees-test-module-mocks')).workspaceCleanupScanSnapshotModuleMock()
)
vi.mock('../workspaces/space-analysis/workspace-space-analysis-snapshot', async () =>
  (await import('./worktrees-test-module-mocks')).workspaceSpaceAnalysisSnapshotModuleMock()
)
vi.mock('../workspaces/cleanup/workspace-cleanup-removal-snapshot-prune', async () =>
  (await import('./worktrees-test-module-mocks')).workspaceCleanupRemovalSnapshotPruneModuleMock()
)
vi.mock('../runtime/workspaces/removal/worktree-teardown', async () =>
  (await import('./worktrees-test-module-mocks')).worktreeTeardownModuleMock()
)
vi.mock('./pty/provider/registry', async () =>
  (await import('./worktrees-test-module-mocks')).ptyRegistryModuleMock()
)
vi.mock('./pty/provider/state-cleanup', async () =>
  (await import('./worktrees-test-module-mocks')).ptyStateCleanupModuleMock()
)

vi.mock('../git/worktrees/removal/worktree-removal', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeRemovalModule>()),
  deleteBranchOfUnregisteredWorktree: vi.fn(async () => ({})),
  finishUnregisteredWorktreeRemoval: vi.fn(async () => ({})),
  removeWorktree: (await import('./worktrees-test-module-mocks')).removeWorktreeMock
}))
vi.mock('../workspaces/removal/worktree-removal-table', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeRemovalTable>()),
  worktreeCheckoutExists: vi.fn(async () => true)
}))
vi.mock('../workspaces/removal/local-worktree-filesystem', async (importOriginal) => {
  const actual = await importOriginal<typeof LocalWorktreeFilesystem>()
  return { ...actual, removeLocalWorktreePath: vi.fn(actual.removeLocalWorktreePath) }
})
vi.mock('../workspaces/removal/worktree-removal-leftover', async (importOriginal) => ({
  ...(await importOriginal<typeof WorktreeRemovalLeftover>()),
  isUnregisteredRemovalLeftover: vi.fn(async () => true)
}))

const featureId = 'repo-1::/workspace/feature-wt'
const GIT_ERROR = "error: failed to delete '/workspace/feature-wt': Operation not permitted"

function remove(args: Record<string, unknown>): Promise<RemoveWorktreeResult> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: worktrees:remove resolves a RemoveWorktreeResult.
  return handlers['worktrees:remove'](null, args) as Promise<RemoveWorktreeResult>
}

async function listFeature(): Promise<DetectedWorktree | undefined> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a repo-scoped worktrees:listDetected resolves a DetectedWorktreeListResult.
  const result = (await handlers['worktrees:listDetected'](null, {
    repoId: 'repo-1'
  })) as DetectedWorktreeListResult
  return result.worktrees.find((row) => row.id === featureId)
}

/** Model Git deregistering a checkout before filesystem removal fails. */
async function failAfterGitDroppedIt(): Promise<void> {
  const [main, feature] = mockKnownFeatureWorktree()
  const result = startBackgroundWorktreeRemoval({
    removal: {
      worktreeId: featureId,
      repoId: 'repo-1',
      repoPath: '/workspace/repo',
      worktree: feature,
      deleteBranch: true,
      force: false
    },
    run: async () => {
      listWorktreesMock.mockResolvedValue([main])
      throw new Error(GIT_ERROR)
    },
    publish: () => {}
  })
  await expect(result).rejects.toThrow(GIT_ERROR)
  await _settlePendingWorktreeRemovalsForTests()
}

describe('a failed delete Git no longer registers, over desktop IPC', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    setupWorktreeHandlers()
  })

  afterEach(() => {
    _resetPendingWorktreeRemovalsForTests()
    vi.mocked(finishUnregisteredWorktreeRemoval).mockClear()
    vi.mocked(deleteBranchOfUnregisteredWorktree).mockClear()
    vi.mocked(worktreeCheckoutExists).mockResolvedValue(true)
  })

  it('requires a fresh Delete for a replacement checkout after a POSIX partial failure', async () => {
    await failAfterGitDroppedIt()
    mockKnownFeatureWorktree()
    removeWorktreeMock.mockResolvedValue({})

    if (process.platform !== 'win32') {
      await expect(remove({ worktreeId: featureId, force: false })).rejects.toThrow(
        /A different checkout/
      )
      expect(removeWorktreeMock).not.toHaveBeenCalled()
      expect(deleteBranchOfUnregisteredWorktree).not.toHaveBeenCalled()
    }

    await remove({ worktreeId: featureId, force: false })
    await _settlePendingWorktreeRemovalsForTests()

    expect(finishUnregisteredWorktreeRemoval).not.toHaveBeenCalled()
    expect(removeWorktreeMock).toHaveBeenCalledWith(
      '/workspace/repo',
      '/workspace/feature-wt',
      false,
      expect.anything()
    )
    listWorktreesMock.mockResolvedValue([mockKnownFeatureWorktree()[0]])
    expect(await listFeature()).toBeUndefined()
  })
})
