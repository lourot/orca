import { describe, expect, it } from 'vitest'
import {
  getDefaultPersistedState,
  getDefaultWorkspaceSession
} from '../../../shared/orca-profiles/constants'
import type { PersistedState } from '../../../shared/orca-profiles/persisted-state-types'
import type { WorkspaceSessionState } from '../../../shared/workspace-session/workspace-session-state-types'

import { migrateWorktreeIdentity } from './worktree-identity-migration'

const REPO = 'repo'
const OLD = `${REPO}::/old/path`
const NEW = `${REPO}::/new/path`

type SessionField = keyof WorkspaceSessionState

const REFERENCE_FIXTURES: Partial<Record<SessionField, Partial<WorkspaceSessionState>>> = {
  activeWorkspaceKey: { activeWorkspaceKey: worktreeWorkspaceKey(OLD) },
  activeWorktreeId: { activeWorktreeId: OLD },
  tabsByWorktree: {
    tabsByWorktree: {
      [OLD]: [
        {
          id: 'tab-1',
          ptyId: null,
          worktreeId: OLD,
          title: 't',
          customTitle: null,
          color: null,
          sortOrder: 0,
          createdAt: 1
        }
      ]
    }
  },
  activeWorktreeIdsOnShutdown: { activeWorktreeIdsOnShutdown: [OLD] },
  openFilesByWorktree: {
    openFilesByWorktree: {
      [OLD]: [
        {
          filePath: '/old/path/a.ts',
          relativePath: 'a.ts',
          worktreeId: OLD,
          language: 'ts',
          dirtyDraftContent: 'unsaved'
        }
      ]
    }
  },
  activeFileIdByWorktree: { activeFileIdByWorktree: { [OLD]: '/old/path/a.ts' } },
  browserTabsByWorktree: {
    browserTabsByWorktree: {
      [OLD]: [
        {
          id: 'bw',
          worktreeId: OLD,
          activePageId: 'p',
          url: 'https://e.com',
          title: 'b',
          loading: false,
          faviconUrl: null,
          canGoBack: false,
          canGoForward: false,
          loadError: null,
          createdAt: 1
        }
      ]
    }
  },
  browserPagesByWorkspace: {
    browserPagesByWorkspace: {
      bw: [
        {
          id: 'p',
          workspaceId: 'bw',
          worktreeId: OLD,
          url: 'https://e.com',
          title: 'E',
          loading: false,
          faviconUrl: null,
          canGoBack: false,
          canGoForward: false,
          loadError: null,
          createdAt: 1
        }
      ]
    }
  },
  activeBrowserTabIdByWorktree: { activeBrowserTabIdByWorktree: { [OLD]: 'bw' } },
  detachedBrowserAnnotationsByWorktree: {
    detachedBrowserAnnotationsByWorktree: {
      [OLD]: [
        {
          id: 'group',
          detachedAt: 1,
          origin: { pageId: 'bp', workspaceId: 'bw', url: 'about:blank', title: '' },
          annotations: []
        }
      ]
    }
  },
  clientHostedBrowserPagesByWorktree: {
    clientHostedBrowserPagesByWorktree: {
      [OLD]: [
        {
          v: 1,
          browserPageId: 'chp',
          workspaceId: OLD,
          browserProfileId: 'profile',
          url: 'https://e.com',
          title: 'E',
          pairedDeviceId: 'device',
          savedAt: 1
        }
      ]
    }
  },
  closedTerminalTabTombstonesByTabId: {
    closedTerminalTabTombstonesByTabId: { 'tab-1': { closedAt: 5, worktreeId: OLD } }
  }
}

function persistedState(session: WorkspaceSessionState): PersistedState {
  return { ...getDefaultPersistedState('/home/test'), workspaceSession: session }
}

describe('migrateWorktreeIdentity worktree-reference coverage', () => {
  // Collector checks keys only; rehydration also requires each row's workspaceId to match.
  it('re-points the workspaceId inside each client-hosted browser page row', () => {
    const session: WorkspaceSessionState = {
      ...getDefaultWorkspaceSession(),
      ...REFERENCE_FIXTURES.clientHostedBrowserPagesByWorktree
    }
    const state = persistedState(session)
    migrateWorktreeIdentity(state, OLD, NEW)
    expect(state.workspaceSession.clientHostedBrowserPagesByWorktree?.[NEW]?.[0]?.workspaceId).toBe(
      NEW
    )
  })

  it('migrates host partitions, not just the local blob', () => {
    const hostSession: WorkspaceSessionState = {
      ...getDefaultWorkspaceSession(),
      ...REFERENCE_FIXTURES.closedTerminalTabTombstonesByTabId
    }
    const state = persistedState(getDefaultWorkspaceSession())
    state.workspaceSessionsByHostId = { 'ssh:target': hostSession }
    expect(migrateWorktreeIdentity(state, OLD, NEW)).toBe(true)
    expect(
      state.workspaceSessionsByHostId?.['ssh:target']?.closedTerminalTabTombstonesByTabId?.['tab-1']
        ?.worktreeId
    ).toBe(NEW)
  })

  it('re-keys a cross-store link by its child and never touches a parent in another store', () => {
    // A copied profile can name the same locator in the other store.
    const parent = {
      installationId: 'other-install',
      workspaceKey: 'worktree:repo::/old/path',
      instanceId: 'parent-instance'
    }
    const state = persistedState(getDefaultWorkspaceSession())
    state.crossStoreLineageByChildKey = {
      'worktree:repo::/old/path': { childWorkspaceKey: 'worktree:repo::/old/path', parent },
      'worktree:repo::/sibling': { childWorkspaceKey: 'worktree:repo::/sibling', parent }
    }

    expect(migrateWorktreeIdentity(state, OLD, NEW)).toBe(true)
    expect(state.crossStoreLineageByChildKey).toEqual({
      'worktree:repo::/new/path': {
        childWorkspaceKey: 'worktree:repo::/new/path',
        parent: {
          installationId: 'other-install',
          workspaceKey: 'worktree:repo::/old/path',
          instanceId: 'parent-instance'
        }
      },
      'worktree:repo::/sibling': {
        childWorkspaceKey: 'worktree:repo::/sibling',
        parent: {
          installationId: 'other-install',
          workspaceKey: 'worktree:repo::/old/path',
          instanceId: 'parent-instance'
        }
      }
    })
  })
})
