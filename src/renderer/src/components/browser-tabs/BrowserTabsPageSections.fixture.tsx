import { defineFixture } from '../../component-fixtures/component-fixture'
import type { BrowserPaletteSearchResult } from '@/lib/browser/palette/browser-palette-search'
import { groupBrowserHistoryRowsByDay } from '../browser-pane/history/browser-history-view-rows'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'
import {
  sortOpenTabsByRecency,
  localFileRowPath,
  type LocalFileLocation
} from './browser-tabs-page-rows'
import { LocalFilesSection, OpenTabsSection } from './BrowserTabsPageSections'

const NOW = new Date(2026, 10, 20, 15, 0).getTime()
const HOUR = 60 * 60 * 1000

function openPage(
  pageId: string,
  worktreeName: string,
  title: string,
  url: string,
  lastActiveAt: number,
  isCurrentPage = false
): BrowserPaletteSearchResult {
  return {
    paletteIdentity: pageId,
    pageId,
    workspaceId: `ws-${pageId}`,
    worktreeId: worktreeName,
    title,
    faviconUrl: null,
    url,
    secondaryText: url,
    secondaryMatches: [],
    workspaceLabel: null,
    repoName: 'acme/orca',
    worktreeName,
    branchName: worktreeName,
    workspaceRanges: [],
    titleRanges: [],
    secondaryRanges: [],
    repoRanges: [],
    worktreeRanges: [],
    branchRanges: [],
    isCurrentPage,
    isCurrentWorktree: isCurrentPage,
    score: 0,
    qualityClass: null,
    rank: null,
    lastActiveAt,
    activity: { ageBucket: null, timestamp: lastActiveAt }
  }
}

function localFile(
  title: string,
  url: string,
  lastVisitedAt: number,
  docWorktreeId?: string
): BrowserAddressBarSuggestion {
  return {
    url,
    title,
    subtitle: url,
    lastVisitedAt,
    visitCount: 1,
    isSearch: false,
    ...(docWorktreeId
      ? { docLocation: { kind: 'workspace-doc', worktreeId: docWorktreeId, filePath: url } }
      : { normalizedUrl: url })
  }
}

const openPages = sortOpenTabsByRecency([
  openPage(
    'p1',
    'browser-tabs',
    'Design review',
    'file:///Users/alice/notes/review.html',
    NOW,
    true
  ),
  openPage('p2', 'browser-tabs', 'Vite dev server', 'http://localhost:5173/', NOW - HOUR),
  openPage('p4', 'main', 'Vite dev server', 'http://localhost:5174/', NOW - 3 * HOUR),
  openPage('p5', 'browser-tabs', 'Vite dev server', 'http://localhost:5175/', NOW - 4 * HOUR),
  openPage('p3', 'main', 'GitHub - acme/orca', 'https://github.com/acme/orca', NOW - 2 * HOUR),
  openPage('p6', 'untagged', 'Documentation', 'https://example.com/docs', NOW - 5 * HOUR)
])

const fileRows = [
  localFile('Design review', 'file:///Users/alice/notes/review.html', NOW - HOUR),
  localFile(
    'Architecture',
    '/Users/alice/acme/orca/docs/architecture.html',
    NOW - 3 * HOUR,
    'main'
  ),
  localFile(
    'Coverage report',
    'file:///Users/alice/acme/orca/coverage/index.html',
    NOW - 26 * HOUR
  ),
  localFile(
    'Coverage report',
    'file:///Users/alice/acme/orca/workspaces/fix-login/coverage/index.html',
    NOW - 27 * HOUR
  )
]

const ORCA = { displayName: 'orca', badgeColor: '#3b82f6' }
const DOCS = { displayName: 'docs-site', badgeColor: '#f59e0b' }

const LOCATIONS: Record<string, LocalFileLocation> = {
  '/Users/alice/acme/orca/docs/architecture.html': {
    workspace: { name: 'main', repo: DOCS, colorTag: '#ffffff' },
    path: 'docs/architecture.html'
  },
  'file:///Users/alice/acme/orca/coverage/index.html': {
    workspace: { name: 'main', repo: ORCA, colorTag: '#3b82f6' },
    path: 'coverage/index.html'
  },
  'file:///Users/alice/acme/orca/workspaces/fix-login/coverage/index.html': {
    workspace: { name: 'fix-login', repo: ORCA, colorTag: '#f59e0b' },
    path: 'coverage/index.html'
  }
}

function Sections({ empty = false }: { empty?: boolean }): React.JSX.Element {
  const rows = empty ? [] : fileRows
  return (
    <div className="bg-background px-4 pb-4">
      <OpenTabsSection
        pages={empty ? [] : openPages}
        workspaceFor={(worktreeId) => ({
          name: worktreeId,
          repo: worktreeId === 'main' ? DOCS : ORCA,
          colorTag: worktreeId === 'untagged' ? null : worktreeId === 'main' ? '#ffffff' : '#3b82f6'
        })}
        locateFile={(filePath) => ({ path: filePath })}
        onOpen={() => {}}
        onClose={() => {}}
      />
      <LocalFilesSection
        days={groupBrowserHistoryRowsByDay(rows)}
        count={rows.length}
        now={NOW}
        isOpen={(row) => row.title === 'Design review'}
        location={(row) => LOCATIONS[row.url] ?? { path: localFileRowPath(row) }}
        onOpen={() => {}}
        onRemove={() => {}}
      />
    </div>
  )
}

export const populated = defineFixture({ width: 1000, render: () => <Sections /> })

export const expanded = defineFixture({
  width: 1000,
  render: () => <Sections />,
  interact: (frame) => {
    for (const button of frame.querySelectorAll<HTMLButtonElement>(
      'button[aria-expanded="false"]'
    )) {
      button.click()
    }
  }
})

export const narrow = defineFixture({ width: 380, render: () => <Sections /> })

export const empty = defineFixture({ width: 1000, render: () => <Sections empty /> })
