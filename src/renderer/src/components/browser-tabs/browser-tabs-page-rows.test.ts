import { describe, expect, it } from 'vitest'
import type { BrowserPage } from '../../../../shared/browser/workspaces/browser-workspace-types'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../shared/worktree/types'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'
import {
  findLocalWorkspaceForFilePath,
  findOpenPageForLocalFileRow,
  foldByTitle,
  isLocalFileHistoryRow,
  localFileRowLocation,
  localFileRowPath
} from './browser-tabs-page-rows'

const doc = { kind: 'workspace-doc' as const, worktreeId: 'wt-2', filePath: '/repo/report.html' }

function row(overrides: Partial<BrowserAddressBarSuggestion>): BrowserAddressBarSuggestion {
  return {
    url: '',
    title: '',
    subtitle: '',
    lastVisitedAt: 1,
    visitCount: 1,
    isSearch: false,
    ...overrides
  }
}

function page(overrides: Partial<BrowserPage>): BrowserPage {
  return {
    id: 'page-1',
    workspaceId: 'ws-1',
    worktreeId: 'wt-1',
    url: '',
    title: '',
    loading: false,
    faviconUrl: null,
    canGoBack: false,
    canGoForward: false,
    loadError: null,
    createdAt: 1,
    ...overrides
  }
}

const fileRow = row({
  url: 'file:///tmp/My%20Report.html',
  normalizedUrl: 'file:///tmp/My%20Report.html'
})
const docRow = row({ url: doc.filePath, docLocation: doc })
const webRow = row({ url: 'https://example.com', normalizedUrl: 'https://example.com' })

describe('browser tabs page rows', () => {
  it.each([
    {
      name: 'file page, open in a tab',
      row: fileRow,
      pages: [page({ url: 'file:///tmp/My%20Report.html' })],
      local: true,
      path: '/tmp/My Report.html',
      open: { worktreeId: 'wt-1', workspaceId: 'ws-1', pageId: 'page-1' }
    },
    {
      name: 'file page, closed',
      row: fileRow,
      pages: [page({ url: 'file:///tmp/other.html' })],
      local: true,
      path: '/tmp/My Report.html',
      open: null
    },
    {
      name: 'workspace doc, open in another workspace',
      row: docRow,
      pages: [page({ id: 'page-9', workspaceId: 'ws-9', worktreeId: 'wt-2', docLocation: doc })],
      local: true,
      path: '/repo/report.html',
      open: { worktreeId: 'wt-2', workspaceId: 'ws-9', pageId: 'page-9' }
    },
    {
      name: 'workspace doc, not matched by a blank page',
      row: docRow,
      pages: [page({ url: '' })],
      local: true,
      path: '/repo/report.html',
      open: null
    },
    {
      name: 'web page',
      row: webRow,
      pages: [],
      local: false,
      path: 'https://example.com',
      open: null
    }
  ])('$name', ({ row: input, pages, local, path, open }) => {
    expect(isLocalFileHistoryRow(input)).toBe(local)
    expect(localFileRowPath(input)).toBe(path)
    expect(findOpenPageForLocalFileRow(input, { 'ws-1': pages })).toEqual(open)
  })
})

function workspace(id: string, path: string, overrides: Partial<Worktree> = {}): Worktree {
  return {
    id,
    repoId: 'repo-local',
    path,
    displayName: id,
    branch: '',
    head: '',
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

const repos: Repo[] = [
  { id: 'repo-local', path: '/u/orca', displayName: 'orca', badgeColor: '', addedAt: 1 },
  {
    id: 'repo-ssh',
    path: '/u/orca',
    displayName: 'orca',
    badgeColor: '',
    addedAt: 1,
    connectionId: 'box'
  }
]
const main = workspace('main', '/u/orca')
const nested = workspace('nested', '/u/orca/workspaces/feature')
const file = '/u/orca/workspaces/feature/coverage/index.html'

describe('findLocalWorkspaceForFilePath', () => {
  it.each([
    {
      name: 'the deepest workspace holding the file',
      workspaces: [main, nested],
      expected: 'nested'
    },
    {
      name: 'a parent workspace when no deeper one holds it',
      workspaces: [main],
      expected: 'main'
    },
    {
      name: 'not a remote workspace at the same path',
      workspaces: [main, workspace('remote', '/u/orca/workspaces/feature', { repoId: 'repo-ssh' })],
      expected: 'main'
    },
    {
      name: 'not an archived workspace',
      workspaces: [main, workspace('old', '/u/orca/workspaces/feature', { isArchived: true })],
      expected: 'main'
    },
    {
      name: 'the active workspace on a tie',
      workspaces: [nested, workspace('active', '/u/orca/workspaces/feature')],
      expected: 'active'
    },
    {
      name: 'none when no workspace holds it',
      workspaces: [workspace('x', '/elsewhere')],
      expected: null
    }
  ])('$name', ({ workspaces, expected }) => {
    expect(
      findLocalWorkspaceForFilePath(file, workspaces, repos, 'active')?.worktreeId ?? null
    ).toBe(expected)
  })
})

describe('localFileRowLocation', () => {
  it.each([
    {
      name: 'a file page inside a workspace shows the workspace and inner path',
      input: row({ url: `file://${file}`, normalizedUrl: `file://${file}` }),
      expected: 'orca/nested/coverage/index.html'
    },
    {
      name: 'a workspace document uses its recorded workspace',
      input: row({
        url: '/u/orca/docs/a.html',
        docLocation: { kind: 'workspace-doc', worktreeId: 'main', filePath: '/u/orca/docs/a.html' }
      }),
      expected: 'orca/main/docs/a.html'
    },
    {
      name: 'a file outside every workspace shows its full path',
      input: row({ url: 'file:///tmp/a.html', normalizedUrl: 'file:///tmp/a.html' }),
      expected: '/tmp/a.html'
    }
  ])('$name', ({ input, expected }) => {
    const { workspace, path } = localFileRowLocation(input, [main, nested], repos, null)
    expect([workspace?.repo?.displayName, workspace?.name, path].filter(Boolean).join('/')).toBe(
      expected
    )
  })
})

describe('foldByTitle', () => {
  it('folds same-titled rows where the most recent one was, keyed by that row', () => {
    const rows = [
      { id: 'a', title: 'Vite' },
      { id: 'b', title: 'Docs' },
      { id: 'c', title: 'Vite' }
    ]
    const folds = foldByTitle(
      rows,
      (row) => row.title,
      (row) => row.id
    )
    expect(folds.map((fold) => [fold.key, fold.title, fold.items.map((row) => row.id)])).toEqual([
      ['a', 'Vite', ['a', 'c']],
      ['b', 'Docs', ['b']]
    ])
  })
})
