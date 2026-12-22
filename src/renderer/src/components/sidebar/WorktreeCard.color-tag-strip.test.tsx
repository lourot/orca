import type { useAppStore } from '@/store'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Worktree } from '../../../../shared/worktree/types'
import { cloneDefaultWorkspaceStatuses } from '../../../../shared/workspace/status/workspace-statuses'

const WORKTREE_CARD_IMPORT_TIMEOUT_MS = 45_000
const WORKTREE_ID = 'repo-1::/repo/worktrees/feature'

vi.mock('@/store', async (importActual) => {
  const actual = await importActual<{ useAppStore: typeof useAppStore }>()
  // fork: unlisted fields come from the real initial state, so upstream's new reads do not need a stub each.
  const getState = () => ({
    ...actual.useAppStore.getInitialState(),
    deleteStateByWorktreeId: {},
    fetchHostedReviewForBranch: vi.fn(),
    fetchIssue: vi.fn(),
    fetchLinearIssue: vi.fn(),
    gitConflictOperationByWorktree: {},
    hostedReviewCache: {},
    issueCache: {},
    linearIssueCache: {},
    openModal: vi.fn(),
    projectGroups: [],
    remoteBranchConflictByWorktreeId: {},
    settings: null,
    sshConnectionStates: new Map(),
    sshTargetLabels: new Map(),
    updateWorktreeMeta: vi.fn(),
    workspacePortScan: null,
    workspaceStatuses: cloneDefaultWorkspaceStatuses().map((status) => ({ ...status })),
    worktreeCardProperties: [],
    tabsByWorktree: {},
    ptyIdsByTabId: {},
    browserTabsByWorktree: {}
  })
  return {
    ...actual,
    useAppStore: Object.assign((selector: (state: unknown) => unknown) => selector(getState()), {
      getState,
      subscribe: () => () => {}
    })
  }
})

vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorktree: vi.fn()
}))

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
  useWorktreeActivityStatus: () => 'idle'
}))

vi.mock('./workspace-card/activity/CacheTimer', () => ({
  default: () => null,
  usePromptCacheCountdownStartedAt: () => null
}))

vi.mock('./workspace-card/activity/WorktreeCardAgents', () => ({
  default: () => null
}))

vi.mock('./workspace-actions/context-menu/WorktreeContextMenu', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
  CLOSE_ALL_CONTEXT_MENUS_EVENT: 'orca:test-close-context-menus',
  WORKTREE_NATIVE_CONTEXT_MENU_ATTR: 'data-worktree-native-context-menu',
  WORKTREE_CONTEXT_MENU_SCOPE_ATTR: 'data-orca-context-menu-scope'
}))

function makeWorktree(overrides: Partial<Worktree> = {}): Worktree {
  return {
    id: WORKTREE_ID,
    repoId: 'repo-1',
    path: '/repo/worktrees/feature',
    displayName: 'Feature tree',
    branch: 'feature/color',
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

describe('WorktreeCard color tag strip', () => {
  it(
    'paints the strip in the tagged color and names it for screen readers',
    async () => {
      const { default: WorktreeCard } = await import('./workspace-card/surface/WorktreeCard')

      const markup = renderToStaticMarkup(
        <WorktreeCard
          worktree={makeWorktree({ colorTag: '#ef4444' })}
          repo={undefined}
          isActive={false}
        />
      )

      expect(markup).toContain('background-color:#ef4444')
      expect(markup).toContain('Group color #ef4444')
    },
    // Why: the first test imports WorktreeCard's whole module graph, slow under parallel load.
    WORKTREE_CARD_IMPORT_TIMEOUT_MS
  )

  it(
    'renders no strip for an untagged workspace',
    async () => {
      const { default: WorktreeCard } = await import('./workspace-card/surface/WorktreeCard')

      const untagged = renderToStaticMarkup(
        <WorktreeCard worktree={makeWorktree()} repo={undefined} isActive={false} />
      )
      const cleared = renderToStaticMarkup(
        <WorktreeCard
          worktree={makeWorktree({ colorTag: null })}
          repo={undefined}
          isActive={false}
        />
      )

      expect(untagged).not.toContain('Group color')
      // A cleared tag must render byte-identically to one that never had a color.
      expect(cleared).toBe(untagged)
    },
    // Why: the first test imports WorktreeCard's whole module graph, slow under parallel load.
    WORKTREE_CARD_IMPORT_TIMEOUT_MS
  )
})
