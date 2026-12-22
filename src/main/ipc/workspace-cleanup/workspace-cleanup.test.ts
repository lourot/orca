import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type { DiffComment, GeneralNote } from '../../../shared/file-review/diff-comment-types'
import type { GitStatusResult } from '../../../shared/git/status/git-status-types'
import type { Repo } from '../../../shared/repository/repo-types'

const {
  lstatMock,
  readFileMock,
  listRepoWorktreesMock,
  getStatusMock,
  gitExecFileAsyncMock,
  getLocalProjectWorktreeGitOptionsMock,
  listRegisteredPtysMock
} = vi.hoisted(() => ({
  lstatMock: vi.fn(),
  readFileMock: vi.fn(),
  listRepoWorktreesMock: vi.fn(),
  getStatusMock: vi.fn(),
  gitExecFileAsyncMock: vi.fn(),
  getLocalProjectWorktreeGitOptionsMock: vi.fn(),
  listRegisteredPtysMock: vi.fn()
}))

vi.mock('node:fs/promises', () => ({
  lstat: lstatMock,
  readFile: readFileMock
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn()
  }
}))

vi.mock('../../workspaces/catalog/repo-worktrees', () => ({
  listRepoWorktrees: listRepoWorktreesMock,
  listRepoWorktreeGraph: listRepoWorktreesMock,
  createFolderWorktree: vi.fn()
}))

vi.mock('../../git/source-control/status-read', () => ({
  getStatus: getStatusMock
}))

vi.mock('../../git/command-runner/git-exec-file', () => ({
  gitExecFileAsync: gitExecFileAsyncMock
}))

vi.mock('../../workspaces/execution-host/project-runtime-git-options', () => ({
  getLocalProjectWorktreeGitOptions: getLocalProjectWorktreeGitOptionsMock
}))

vi.mock('../../memory/pty-registry', () => ({
  listRegisteredPtys: listRegisteredPtysMock
}))

// Real snapshot persistence is covered in workspace-cleanup-snapshot-ipc.test.ts.
vi.mock('../../workspaces/cleanup/workspace-cleanup-scan-snapshot', () => ({
  persistWorkspaceCleanupScanResult: vi.fn(async () => undefined),
  readWorkspaceCleanupScanSnapshot: vi.fn(async () => null)
}))

import { scanWorkspaceCleanup } from './workspace-cleanup-scan'

const NOW = 1_700_000_000_000
const REPO: Repo = {
  id: 'repo-1',
  path: '/repo',
  displayName: 'Repo',
  badgeColor: '#000',
  addedAt: NOW,
  symlinkPaths: ['node_modules']
}

function makeStore(
  options: {
    baseRef?: string
    diffComments?: DiffComment[]
    generalNotes?: GeneralNote[]
    lastActivityAt?: number
    linkedIssue?: number | null
    repos?: Repo[]
  } = {}
): Store {
  const baseRef = Object.hasOwn(options, 'baseRef') ? options.baseRef : 'origin/main'
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the scan only reads these store members.
  return {
    getRepos: () => options.repos ?? [REPO],
    getWorktreeMeta: () => ({
      linkedPR: null,
      linkedIssue: options.linkedIssue ?? null,
      lastActivityAt: options.lastActivityAt ?? NOW - 40 * 24 * 60 * 60 * 1000,
      baseRef,
      diffComments: options.diffComments,
      generalNotes: options.generalNotes
    }),
    getAllWorktreeMeta: () => ({}),
    getGitHubCache: () => ({
      pr: {},
      issue: {}
    })
  } as unknown as Store
}

describe('workspace cleanup scan', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    lstatMock.mockReset()
    readFileMock.mockReset()
    listRepoWorktreesMock.mockReset()
    getStatusMock.mockReset()
    gitExecFileAsyncMock.mockReset()
    getLocalProjectWorktreeGitOptionsMock.mockReset().mockReturnValue({})
    listRegisteredPtysMock.mockReset()
    listRegisteredPtysMock.mockReturnValue([])
    lstatMock.mockResolvedValue({ mtimeMs: 0 })
    readFileMock.mockRejectedValue(new Error('not a gitdir pointer'))
    vi.mocked(ipcMain.handle).mockReset()
    vi.mocked(ipcMain.removeHandler).mockReset()
    listRepoWorktreesMock.mockResolvedValue([
      {
        path: '/repo-feature',
        head: 'abc123',
        branch: 'refs/heads/feature',
        isBare: false,
        isMainWorktree: false
      }
    ])
    getStatusMock.mockResolvedValue({
      entries: [],
      conflictOperation: 'unknown',
      upstreamStatus: { hasUpstream: true, ahead: 0, behind: 0 }
    } satisfies GitStatusResult)
    gitExecFileAsyncMock.mockResolvedValue({ stdout: '0\n', stderr: '' })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('counts general notes with diff notes as cleanup context', async () => {
    const result = await scanWorkspaceCleanup(
      makeStore({
        baseRef: undefined,
        diffComments: [
          {
            id: 'comment-1',
            worktreeId: 'repo-1::/repo-feature',
            filePath: 'src/file.ts',
            lineNumber: 12,
            body: 'Follow up before deleting',
            createdAt: NOW - 2_000,
            side: 'modified'
          }
        ],
        generalNotes: [
          { id: 'g-1', worktreeId: 'repo-1::/repo-feature', body: 'Ship it', createdAt: NOW - 500 }
        ]
      })
    )

    expect(result.candidates[0]?.localContext).toMatchObject({
      diffCommentCount: 2,
      newestDiffCommentAt: NOW - 500
    })
  })
})
