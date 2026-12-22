import { BrowserFavicon } from '@/components/browser-pane/describe-page/browser-favicon'
import { translate } from '@/i18n/i18n'
import {
  formatBrowserPaletteUrl,
  type BrowserPaletteSearchResult
} from '@/lib/browser/palette/browser-palette-search'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { fileUrlPath, foldByTitle, type LocalFileLocation } from './browser-tabs-page-rows'
import {
  EmptyNote,
  FileLocation,
  ROW_CLASS,
  ROW_LIST_CLASS,
  RowActionButton,
  RowText,
  RowSlot,
  SectionHeading,
  TitleFoldRow,
  WorkspaceColorStrip
} from './BrowserTabsPageRowParts'

type RowProps = {
  onOpen: (page: BrowserPaletteSearchResult) => void
  onClose: (pageId: string) => void
  /** Where a local file lives, so `file:` tabs read like recent local files. */
  locateFile: (filePath: string) => LocalFileLocation
  /** The tab's host-qualified workspace, including its project and color. */
  workspaceFor: (
    worktreeId: string,
    executionHostId?: ExecutionHostId
  ) => LocalFileLocation['workspace']
}

/**
 * The tab's workspace and URL; a `file:` tab reads like a recent local file, falling back to the
 * tab's own workspace and the full path when no workspace holds the file.
 */
function tabLocation(
  page: BrowserPaletteSearchResult,
  { locateFile, workspaceFor }: Pick<RowProps, 'locateFile' | 'workspaceFor'>
): LocalFileLocation {
  const workspace = workspaceFor(page.worktreeId, page.executionHostId) ?? {
    name: page.worktreeName
  }
  const filePath = fileUrlPath(page.url)
  if (!filePath) {
    return { workspace, path: formatBrowserPaletteUrl(page.url) }
  }
  const located = locateFile(filePath)
  return located.workspace ? located : { workspace, path: filePath }
}

function TabIcon({ faviconUrl }: { faviconUrl: string | null }): React.JSX.Element {
  return (
    <BrowserFavicon faviconUrl={faviconUrl} className="mt-0.5 size-4 shrink-0 text-browsers-icon" />
  )
}

function OpenTabRow({
  page,
  nested,
  onOpen,
  onClose,
  ...locate
}: RowProps & { page: BrowserPaletteSearchResult; nested: boolean }): React.JSX.Element {
  const location = tabLocation(page, locate)
  const detail = <FileLocation location={location} url={!fileUrlPath(page.url)} />
  return (
    <li className="group/row flex items-center gap-1">
      {nested ? null : <RowSlot />}
      <button
        type="button"
        className={ROW_CLASS}
        data-current={page.isCurrentPage || undefined}
        aria-current={page.isCurrentPage ? 'true' : undefined}
        onClick={() => onOpen(page)}
      >
        <WorkspaceColorStrip colorTag={location.workspace?.colorTag} />
        {/* A folded tab shares the title above it, so its location is the label. */}
        {nested ? (
          <RowText title={detail} />
        ) : (
          <>
            <TabIcon faviconUrl={page.faviconUrl} />
            <RowText title={page.title || formatBrowserPaletteUrl(page.url)} detail={detail} />
          </>
        )}
      </button>
      <RowActionButton
        label={translate('auto.components.browser-tabs.BrowserTabsPage.closeTab', 'Close tab')}
        onClick={() => onClose(page.pageId)}
      />
    </li>
  )
}

/**
 * Every open tab, most recently used first; tabs sharing a title fold into one row that opens the
 * most recent. Each row names its workspace, as recent local files do.
 */
export function OpenTabsSection({
  pages,
  ...rowProps
}: RowProps & { pages: readonly BrowserPaletteSearchResult[] }): React.JSX.Element {
  return (
    <section>
      <SectionHeading
        label={translate('auto.components.browser-tabs.BrowserTabsPage.openTabs', 'Open tabs')}
        count={pages.length}
      />
      {pages.length === 0 ? (
        <EmptyNote>
          {translate(
            'auto.components.browser-tabs.BrowserTabsPage.noOpenTabs',
            'No browser tabs are open.'
          )}
        </EmptyNote>
      ) : (
        <ul className={ROW_LIST_CLASS}>
          {foldByTitle(
            pages,
            (page) => page.title || page.url,
            (page) => page.paletteIdentity
          ).map((fold) =>
            fold.items.length === 1 ? (
              <OpenTabRow key={fold.key} page={fold.items[0]} nested={false} {...rowProps} />
            ) : (
              <TitleFoldRow
                key={fold.key}
                icon={<TabIcon faviconUrl={fold.items[0].faviconUrl} />}
                title={fold.title}
                detail={
                  <FileLocation
                    location={tabLocation(fold.items[0], rowProps)}
                    url={!fileUrlPath(fold.items[0].url)}
                  />
                }
                colorTag={tabLocation(fold.items[0], rowProps).workspace?.colorTag}
                moreCount={fold.items.length - 1}
                current={fold.items.some((page) => page.isCurrentPage)}
                onOpen={() => rowProps.onOpen(fold.items[0])}
              >
                {fold.items.slice(1).map((page) => (
                  <OpenTabRow key={page.paletteIdentity} page={page} nested {...rowProps} />
                ))}
              </TitleFoldRow>
            )
          )}
        </ul>
      )}
    </section>
  )
}
