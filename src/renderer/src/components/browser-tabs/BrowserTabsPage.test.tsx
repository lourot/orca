// @vitest-environment happy-dom

import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import { TooltipProvider } from '@/components/ui/tooltip'
import type {
  BrowserPage,
  BrowserWorkspace
} from '../../../../shared/browser/workspaces/browser-workspace-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  makeFolderWorkspace,
  makeRepo,
  makeUnifiedTab,
  makeWorktree
} from '../worktree-jump/worktree-jump-palette-test-fixtures'
import BrowserTabsPage from './BrowserTabsPage'

const initialState = useAppStore.getInitialState()
afterEach(() => {
  cleanup()
  useAppStore.setState(initialState, true)
})

describe('BrowserTabsPage workspace colors', () => {
  it('keeps host colors independent through folds and live changes, including folder and file rows', async () => {
    const user = userEvent.setup()
    const local = makeWorktree('same', 'Local workspace', {
      hostId: 'local',
      colorTag: '#ef4444',
      path: '/repo'
    })
    const remote = makeWorktree('same', 'Remote workspace', {
      hostId: 'runtime:box',
      colorTag: '#3b82f6'
    })
    const nested = makeWorktree('nested', 'Nested workspace', {
      path: '/repo/child',
      colorTag: '#f59e0b'
    })
    const folder = makeFolderWorkspace({ colorTag: '#ffffff' })
    const browserTabsByWorktree: Record<string, BrowserWorkspace[]> = {}
    const browserPagesByWorkspace: Record<string, BrowserPage[]> = {}
    const unifiedTabsByWorktree: Record<string, Tab[]> = {}
    const destinations = [
      {
        id: 'local',
        owner: local.id,
        host: local.hostId,
        title: 'Shared title',
        url: 'https://local.example.com'
      },
      {
        id: 'remote',
        owner: remote.id,
        host: remote.hostId,
        title: 'Shared title',
        url: 'https://remote.example.com'
      },
      {
        id: 'folder',
        owner: folderWorkspaceKey(folder.id),
        host: undefined,
        title: 'Folder tab',
        url: 'https://folder.example.com'
      },
      {
        id: 'file',
        owner: local.id,
        host: local.hostId,
        title: 'File tab',
        url: 'file:///repo/child/report.html'
      }
    ]
    for (const target of destinations) {
      const page: BrowserPage = {
        id: `page-${target.id}`,
        workspaceId: `browser-${target.id}`,
        worktreeId: target.owner,
        title: target.title,
        url: target.url,
        loading: false,
        faviconUrl: null,
        canGoBack: false,
        canGoForward: false,
        loadError: null,
        createdAt: 1
      }
      ;(browserTabsByWorktree[target.owner] ??= []).push({
        ...page,
        id: page.workspaceId,
        activePageId: page.id,
        pageIds: [page.id]
      })
      browserPagesByWorkspace[page.workspaceId] = [page]
      ;(unifiedTabsByWorktree[target.owner] ??= []).push({
        ...makeUnifiedTab(target.id, target.owner, page.workspaceId, target.title),
        contentType: 'browser',
        executionHostId: target.host,
        lastFocusedAt: target.id === 'local' ? 2 : 1
      })
    }
    useAppStore.setState({
      repos: [makeRepo()],
      worktreesByRepo: { 'repo-1': [local, remote, nested] },
      folderWorkspaces: [folder],
      browserTabsByWorktree,
      browserPagesByWorkspace,
      unifiedTabsByWorktree,
      browserUrlHistory: [
        {
          url: 'file:///repo/child/report.html',
          normalizedUrl: 'file:///repo/child/report.html',
          title: 'Recent report',
          lastVisitedAt: Date.now(),
          visitCount: 1
        }
      ],
      workspaceDocHistory: [
        {
          docLocation: {
            kind: 'workspace-doc',
            worktreeId: folderWorkspaceKey(folder.id),
            filePath: `${folder.folderPath}/notes.html`
          },
          title: 'Folder notes',
          lastVisitedAt: Date.now(),
          visitCount: 1
        }
      ]
    })
    render(
      <TooltipProvider>
        <BrowserTabsPage />
      </TooltipProvider>
    )

    const colorOf = (name: RegExp): string | undefined => {
      const button = screen.getByRole('button', { name })
      const label = within(button).queryByText(/^Group color /)
      const strip = button.querySelector<HTMLElement>(':scope > span[aria-hidden="true"][style]')
      expect(Boolean(strip)).toBe(Boolean(label))
      return strip?.style.backgroundColor
    }
    expect(colorOf(/Shared title/)).toBe('#ef4444')
    expect(colorOf(/Folder tab/)).toBe('#ffffff')
    expect(colorOf(/File tab/)).toBe('#f59e0b')
    expect(colorOf(/Recent report/)).toBe('#f59e0b')
    expect(colorOf(/Folder notes/)).toBe('#ffffff')

    await user.click(screen.getByRole('button', { name: 'Show 1 more' }))
    expect(colorOf(/remote\.example\.com/)).toBe('#3b82f6')
    act(() =>
      useAppStore.setState({
        worktreesByRepo: { 'repo-1': [{ ...local, colorTag: '#22c55e' }, remote, nested] }
      })
    )
    expect(colorOf(/Shared title/)).toBe('#22c55e')
    expect(colorOf(/remote\.example\.com/)).toBe('#3b82f6')
    act(() =>
      useAppStore.setState({
        worktreesByRepo: { 'repo-1': [{ ...local, colorTag: null }, remote, nested] }
      })
    )
    expect(colorOf(/Shared title/)).toBeUndefined()
    expect(colorOf(/remote\.example\.com/)).toBe('#3b82f6')
  })
})
