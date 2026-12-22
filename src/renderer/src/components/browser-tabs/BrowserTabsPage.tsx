import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  buildPaletteWorktreeIndex,
  resolvePaletteWorktree
} from '@/lib/workspace/search/palette-repo-resolution'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import {
  groupBrowserHistoryRowsByDay,
  listBrowserHistoryRows
} from '../browser-pane/history/browser-history-view-rows'
import { useRemoveHistoryRow } from '../browser-pane/history/browser-history-row-removal'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'
import {
  findOpenPageForLocalFileRow,
  sortOpenTabsByRecency,
  isLocalFileHistoryRow,
  localFileRowLocation,
  locateLocalFile,
  workspaceRepo
} from './browser-tabs-page-rows'
import { jumpToBrowserPage, openLocalFileRow } from './browser-tabs-page-actions'
import { useBrowserTabsPageOpenTabs } from './use-browser-tabs-page-open-tabs'
import { LocalFilesSection, OpenTabsSection } from './BrowserTabsPageSections'

/** Every open browser tab across workspaces, and the local files recently opened in the browser. */
export default function BrowserTabsPage(): React.JSX.Element {
  const closePage = useAppStore((s) => s.closeBrowserTabsPage)
  const closeBrowserPage = useAppStore((s) => s.closeBrowserPage)
  const browserUrlHistory = useAppStore((s) => s.browserUrlHistory)
  const workspaceDocHistory = useAppStore((s) => s.workspaceDocHistory)
  const browserPagesByWorkspace = useAppStore((s) => s.browserPagesByWorkspace)
  const repos = useAppStore((s) => s.repos)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const removeHistoryRow = useRemoveHistoryRow()
  const [query, setQuery] = useState('')
  const [now] = useState(() => Date.now())
  const deferredQuery = useDeferredValue(query)

  const { results: openTabs, workspaces } = useBrowserTabsPageOpenTabs(deferredQuery)
  const sortedOpenTabs = useMemo(() => sortOpenTabsByRecency(openTabs), [openTabs])
  const localFileRows = useMemo(
    () =>
      listBrowserHistoryRows(browserUrlHistory, workspaceDocHistory, deferredQuery).filter(
        isLocalFileHistoryRow
      ),
    [browserUrlHistory, workspaceDocHistory, deferredQuery]
  )
  const localFileDays = useMemo(() => groupBrowserHistoryRowsByDay(localFileRows), [localFileRows])
  const isOpen = useMemo(
    () => (row: BrowserAddressBarSuggestion) =>
      findOpenPageForLocalFileRow(row, browserPagesByWorkspace) !== null,
    [browserPagesByWorkspace]
  )
  const workspaceFor = useMemo(() => {
    const index = buildPaletteWorktreeIndex(workspaces)
    return (worktreeId: string, executionHostId?: ExecutionHostId) => {
      const workspace = resolvePaletteWorktree(index, worktreeId, executionHostId)
      return workspace
        ? {
            name: workspace.displayName,
            repo: workspaceRepo(workspace, repos),
            colorTag: workspace.colorTag
          }
        : undefined
    }
  }, [workspaces, repos])
  const locateFile = useMemo(
    () => (filePath: string) =>
      locateLocalFile(filePath, undefined, workspaces, repos, activeWorktreeId),
    [workspaces, repos, activeWorktreeId]
  )
  const location = useMemo(
    () => (row: BrowserAddressBarSuggestion) =>
      localFileRowLocation(row, workspaces, repos, activeWorktreeId),
    [workspaces, repos, activeWorktreeId]
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }
      event.preventDefault()
      closePage()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closePage])

  return (
    <main className="relative flex h-full min-h-0 flex-1 flex-col bg-background pt-5 text-foreground md:pt-6">
      <header
        className="flex shrink-0 items-center gap-3 px-3 pb-2 md:px-5"
        // Why: no stacked center titlebar on this page; keep the title clear of Windows/Linux window controls.
        style={{ paddingRight: 'max(0.75rem, var(--window-controls-width, 0px))' }}
      >
        <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-2">
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold leading-8">
            {translate('auto.components.browser-tabs.BrowserTabsPage.title', 'Browser')}
          </h1>
          <div className="w-64 max-w-[50%]">
            <Input
              type="search"
              value={query}
              autoFocus
              aria-label={translate(
                'auto.components.browser-tabs.BrowserTabsPage.search',
                'Search tabs and local files'
              )}
              placeholder={translate(
                'auto.components.browser-tabs.BrowserTabsPage.search',
                'Search tabs and local files'
              )}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // First Escape clears the search; the page-level listener closes on the next one.
                if (event.key === 'Escape' && query) {
                  event.preventDefault()
                  setQuery('')
                }
              }}
            />
          </div>
        </div>
      </header>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-2 pb-6 md:px-4">
        <div className="mx-auto w-full max-w-7xl">
          <OpenTabsSection
            pages={sortedOpenTabs}
            workspaceFor={workspaceFor}
            locateFile={locateFile}
            onOpen={jumpToBrowserPage}
            onClose={closeBrowserPage}
          />
          <LocalFilesSection
            days={localFileDays}
            count={localFileRows.length}
            now={now}
            isOpen={isOpen}
            location={location}
            onOpen={openLocalFileRow}
            onRemove={removeHistoryRow}
          />
        </div>
      </div>
    </main>
  )
}
