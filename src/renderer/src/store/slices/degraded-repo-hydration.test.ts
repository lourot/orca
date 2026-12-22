import { expect, it, vi } from 'vitest'
import type { WorkspaceSessionState } from '../../../../shared/workspace-session/workspace-session-state-types'
import { getDefaultWorkspaceSession } from '../../../../shared/orca-profiles/constants'
import { createTestStore } from '../testing/app-store-test-fixture'

vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))
vi.stubGlobal('window', { api: {} })

const WORKTREE_ID = 'repo1::/path/degraded'

function hydrateWithRepoScan(
  store: ReturnType<typeof createTestStore>,
  session: WorkspaceSessionState,
  authoritative = false
): void {
  store.setState({
    repos: [{ id: 'repo1', path: '/repo1', displayName: 'Repo 1', badgeColor: '#000', addedAt: 0 }],
    worktreesByRepo: { repo1: [] },
    detectedWorktreesByRepo: {
      repo1: {
        repoId: 'repo1',
        authoritative,
        source: authoritative ? 'git' : 'metadata-fallback',
        worktrees: []
      }
    }
  })
  store.getState().hydrateWorkspaceSession(session)
  store.getState().hydrateTabsSession(session)
  store.getState().hydrateEditorSession(session)
  store.getState().hydrateBrowserSession(session)
}

it('keeps unsent notes of a degraded worktree whose browser tabs were all closed', () => {
  const groups = [
    {
      id: 'notes-1',
      detachedAt: 1,
      origin: {
        pageId: 'page-closed',
        workspaceId: 'browser-closed',
        url: 'https://example.com',
        title: 'Example'
      },
      annotations: []
    }
  ]
  const session: WorkspaceSessionState = {
    ...getDefaultWorkspaceSession(),
    detachedBrowserAnnotationsByWorktree: { [WORKTREE_ID]: groups }
  }
  const store = createTestStore()

  hydrateWithRepoScan(store, session)

  expect(store.getState().detachedBrowserAnnotationsByWorktree).toEqual({ [WORKTREE_ID]: groups })
})
