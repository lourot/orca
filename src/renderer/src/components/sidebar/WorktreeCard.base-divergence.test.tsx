import type { useAppStore } from '@/store'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'

vi.mock('@/store', async (importActual) => {
  const actual = await importActual<{ useAppStore: typeof useAppStore }>()
  // fork: unlisted fields come from the real initial state, so upstream's new reads do not need a stub each.
  const getState = () => ({
    ...actual.useAppStore.getInitialState(),
    agentActivityDisplayMode: undefined,
    browserTabsByWorktree: {},
    createBrowserTab: vi.fn(),
    deleteStateByWorktreeId: {},
    fetchHostedReviewForBranch: vi.fn(),
    fetchIssue: vi.fn(),
    fetchLinearIssue: vi.fn(),
    gitConflictOperationByWorktree: {},
    hostedReviewCache: {},
    issueCache: {},
    linearIssueCache: {},
    openModal: vi.fn(),
    openTaskPage: vi.fn(),
    projectGroups: [],
    ptyIdsByTabId: {},
    recordFeatureInteraction: vi.fn(),
    remoteBranchConflictByWorktreeId: {},
    setRemoteBrowserPageHandle: vi.fn(),
    replaceWorkspacePortScans: vi.fn(),
    setWorkspacePortScanRefreshing: vi.fn(),
    repos: [makeRepo()],
    settings: { compactWorktreeCards: false },
    sshConnectionStates: new Map(),
    sshTargetLabels: new Map(),
    tabsByWorktree: {},
    updateWorktreeMeta: vi.fn(),
    workspacePortScan: null,
    worktreeCardProperties: ['status']
  })
  return {
    ...actual,
    useAppStore: Object.assign((selector: (state: unknown) => unknown) => selector(getState()), {
      getState
    })
  }
})

vi.mock('./workspace-card/activity/useWorktreeAgentRows', () => ({
  useAgentPresentation: () => undefined,
  useWorktreeAgentRows: () => [],
  useWorktreeAgentRow: () => undefined
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: ReactNode }) => <>{children}</>
}))

vi.mock('./workspace-card/activity/use-worktree-activity-status', () => ({
  useWorktreeActivityStatus: () => 'active'
}))

vi.mock('./workspace-actions/sleep/use-worktree-sleep-state', () => ({
  selectIsSleepingWorktree: () => false,
  useIsSleepingWorktree: () => false
}))

vi.mock('./workspace-actions/context-menu/WorktreeContextMenu', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
  WORKTREE_CONTEXT_MENU_SCOPE_ATTR: 'data-orca-context-menu-scope',
  WORKTREE_NATIVE_CONTEXT_MENU_ATTR: 'data-worktree-native-context-menu'
}))

function makeRepo(): Repo {
  return { id: 'repo-1', path: '/repo', displayName: 'orca', badgeColor: '#999999', addedAt: 1 }
}

function makeWorktree(overrides: Partial<Worktree> = {}): Worktree {
  return {
    id: 'repo-1::/repo/worktrees/feature',
    repoId: 'repo-1',
    path: '/repo/worktrees/feature',
    displayName: 'Feature work',
    branch: 'feature/local-branch',
    head: 'abc123',
    isBare: false,
    isMainWorktree: false,
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1,
    ...overrides
  }
}

async function renderCard(baseRef: string): Promise<string> {
  const { default: WorktreeCard } = await import('./workspace-card/surface/WorktreeCard')
  return renderToStaticMarkup(
    <WorktreeCard
      worktree={makeWorktree()}
      repo={makeRepo()}
      isActive={false}
      baseDivergence={{ baseRef, ahead: 2, behind: 1 }}
    />
  )
}

describe('WorktreeCard base divergence', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('names the base branch next to the ahead/behind counts', async () => {
    const markup = await renderCard('refs/remotes/origin/main')

    expect(markup).toContain('data-worktree-card-base-ref=""')
    expect(markup).toContain('>origin/main</span>')
    expect(markup).toContain('↓1 ↑2')
    expect(markup).toContain('1 commit behind origin/main')
  }, 30_000)
})
