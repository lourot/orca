import { FileText } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { BrowserHistoryDay } from '../browser-pane/history/browser-history-view-rows'
import { browserHistoryRowKey } from '../browser-pane/history/browser-history-view-rows'
import {
  formatDayHeading,
  getHistoryFormats
} from '../browser-pane/history/browser-history-day-format'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'
import { getRuntimePathBasename } from '../../../../shared/file-access/cross-platform-path'
import {
  EmptyNote,
  ROW_CLASS,
  ROW_LIST_CLASS,
  RowActionButton,
  RowSlot,
  TRAILING_TEXT_CLASS,
  RowText,
  FileLocation,
  SectionHeading,
  TitleFoldRow,
  WorkspaceColorStrip
} from './BrowserTabsPageRowParts'
import { foldByTitle, type LocalFileLocation } from './browser-tabs-page-rows'

export { OpenTabsSection } from './BrowserTabsOpenTabsSection'

type LocalFileRowProps = {
  isOpen: (row: BrowserAddressBarSuggestion) => boolean
  location: (row: BrowserAddressBarSuggestion) => LocalFileLocation
  onOpen: (row: BrowserAddressBarSuggestion) => void
  onRemove: (row: BrowserAddressBarSuggestion) => void
  timeFormat: Intl.DateTimeFormat
}

function localFileTitle(row: BrowserAddressBarSuggestion, location: LocalFileLocation): string {
  return row.title || getRuntimePathBasename(location.path)
}

/** "Open" while a tab shows the file, else the time of the last visit. */
function VisitMarker({
  open,
  visitedAt,
  timeFormat
}: {
  open: boolean
  visitedAt: number
  timeFormat: Intl.DateTimeFormat
}): React.JSX.Element {
  return open ? (
    <span className={TRAILING_TEXT_CLASS}>
      {translate('auto.components.browser-tabs.BrowserTabsPage.open', 'Open')}
    </span>
  ) : (
    <time dateTime={new Date(visitedAt).toISOString()} className={TRAILING_TEXT_CLASS}>
      {timeFormat.format(visitedAt)}
    </time>
  )
}

function FileIcon(): React.JSX.Element {
  return <FileText className="mt-0.5 size-4 shrink-0 text-browsers-icon" />
}

function LocalFileRow({
  row,
  nested,
  isOpen,
  location,
  onOpen,
  onRemove,
  timeFormat
}: LocalFileRowProps & {
  row: BrowserAddressBarSuggestion
  nested: boolean
}): React.JSX.Element {
  const where = location(row)
  return (
    <li className="group/row flex items-center gap-1">
      {nested ? null : <RowSlot />}
      <button type="button" className={ROW_CLASS} onClick={() => onOpen(row)}>
        <WorkspaceColorStrip colorTag={where.workspace?.colorTag} />
        {/* A folded file shares the title above it, so its location is the label. */}
        {nested ? (
          <RowText title={<FileLocation location={where} />} />
        ) : (
          <>
            <FileIcon />
            <RowText
              title={localFileTitle(row, where)}
              detail={<FileLocation location={where} />}
            />
          </>
        )}
        <VisitMarker open={isOpen(row)} visitedAt={row.lastVisitedAt} timeFormat={timeFormat} />
      </button>
      <RowActionButton
        label={translate('browser.history.remove', 'Remove from history')}
        onClick={() => onRemove(row)}
      />
    </li>
  )
}

export function LocalFilesSection({
  days,
  count,
  now,
  isOpen,
  location,
  onOpen,
  onRemove
}: {
  days: readonly BrowserHistoryDay[]
  count: number
  /** Fixed per page visit so day headings stay stable while it is open. */
  now: number
  isOpen: (row: BrowserAddressBarSuggestion) => boolean
  /** The row's project, workspace and path, or its full path outside any workspace. */
  location: (row: BrowserAddressBarSuggestion) => LocalFileLocation
  onOpen: (row: BrowserAddressBarSuggestion) => void
  onRemove: (row: BrowserAddressBarSuggestion) => void
}): React.JSX.Element {
  const { dateFormat, timeFormat } = getHistoryFormats()
  const rowProps = { isOpen, location, onOpen, onRemove, timeFormat }
  return (
    <section>
      <SectionHeading
        label={translate(
          'auto.components.browser-tabs.BrowserTabsPage.localFiles',
          'Recent local files'
        )}
        count={count}
      />
      {days.length === 0 ? (
        <EmptyNote>
          {translate(
            'auto.components.browser-tabs.BrowserTabsPage.noLocalFiles',
            'Local files you open in the browser appear here.'
          )}
        </EmptyNote>
      ) : (
        days.map((day) => (
          <div key={day.startsAt} className="pb-2">
            <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-foreground">
              {formatDayHeading(day.startsAt, now, dateFormat)}
            </h3>
            <ul className={ROW_LIST_CLASS}>
              {foldByTitle(
                day.rows,
                (row) => localFileTitle(row, location(row)),
                browserHistoryRowKey
              ).map((fold) =>
                fold.items.length === 1 ? (
                  <LocalFileRow key={fold.key} row={fold.items[0]} nested={false} {...rowProps} />
                ) : (
                  <TitleFoldRow
                    key={fold.key}
                    icon={<FileIcon />}
                    title={fold.title}
                    detail={<FileLocation location={location(fold.items[0])} />}
                    colorTag={location(fold.items[0]).workspace?.colorTag}
                    moreCount={fold.items.length - 1}
                    onOpen={() => onOpen(fold.items[0])}
                    trailing={
                      <VisitMarker
                        open={fold.items.some(isOpen)}
                        visitedAt={fold.items[0].lastVisitedAt}
                        timeFormat={timeFormat}
                      />
                    }
                  >
                    {fold.items.slice(1).map((row) => (
                      <LocalFileRow
                        key={browserHistoryRowKey(row)}
                        row={row}
                        nested
                        {...rowProps}
                      />
                    ))}
                  </TitleFoldRow>
                )
              )}
            </ul>
          </div>
        ))
      )}
    </section>
  )
}
