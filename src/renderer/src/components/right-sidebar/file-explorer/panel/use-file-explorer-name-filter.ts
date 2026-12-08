import { useCallback, useMemo, useState } from 'react'
import {
  useRuntimeFileListForWorktree,
  type RuntimeFileListState
} from '@/components/file-actions/quick-open/quick-open-file-list'
import {
  isFileExplorerNameFilterQueryTooLarge,
  type FileExplorerNameFilterProjectionSource
} from '../tree/file-explorer-name-filter-projection'
import { QUICK_OPEN_EXCLUDE_PATTERN_MAX_CODE_UNITS } from '../../../../../../shared/quick-open-listing-limits'

// Why: each change re-lists the whole worktree, so wait until typing in the exclude field pauses.
const EXCLUDE_PATTERN_DEBOUNCE_MS = 250

type UseFileExplorerNameFilterResult = {
  hasNameFilterQuery: boolean
  nameFilterFiles: RuntimeFileListState
  /** null while the listing for this query is loading. */
  nameMatches: NameMatchResults | null
  /** Too large to list here or on the host, so an empty result describes no search. */
  nameQuerySkipped: boolean
  /** Show all is on for this query, so `nameMatches` lists every match. */
  showingAllNames: boolean
  showAllNameMatches: () => void
}

/** Name half of the combined search: the same listing request as the old name filter, projected to flat ranked rows. */
export function useFileExplorerNameFilter({
  isFilesViewActive,
  activeWorktreeId,
  excludePattern
}: {
  query: string
  activeWorktreeId: string | null
  /** The search strip's "files to exclude" value, shared with Contents search. */
  excludePattern: string
}): UseFileExplorerNameFilterResult {
  const [nameFilterQuery, setNameFilterQuery] = useState('')
  const [nameFilterCollapsedPaths, setNameFilterCollapsedPaths] = useState<Set<string>>(
    () => new Set()
  )
  const hasNameFilterQuery = nameFilterQuery.trim().length > 0
  const [debouncedExcludePattern, setDebouncedExcludePattern] = useState(excludePattern)
  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedExcludePattern(excludePattern),
      EXCLUDE_PATTERN_DEBOUNCE_MS
    )
    return () => clearTimeout(timer)
  }, [excludePattern])
  const nameFilterRequestTooLarge = useMemo(
    () =>
      isFileExplorerNameFilterQueryTooLarge(nameFilterQuery) ||
      debouncedExcludePattern.length > QUICK_OPEN_EXCLUDE_PATTERN_MAX_CODE_UNITS,
    [debouncedExcludePattern, nameFilterQuery]
  )
  const hasNameFilter = isFilesViewActive && hasNameFilterQuery
  // Clear on deactivation during render so the tree never commits stale filter collapses.
  const [prevHasNameFilter, setPrevHasNameFilter] = useState(hasNameFilter)
  if (prevHasNameFilter !== hasNameFilter) {
    setPrevHasNameFilter(hasNameFilter)
    if (!hasNameFilter && nameFilterCollapsedPaths.size > 0) {
      setNameFilterCollapsedPaths(new Set())
    }
  }
  const nameFilterFiles = useRuntimeFileListForWorktree({
    enabled: hasNameFilter && !nameFilterRequestTooLarge,
    worktreeId: activeWorktreeId,
    query: nameFilterQuery,
    hostFilterWhenCapped: true,
    excludePattern: debouncedExcludePattern
  })
  const nameFilterSource = useMemo(
    () =>
      hasNameFilter
        ? {
            query: nameFilterQuery,
            operationOwner: nameFilterFiles.operationOwner,
            relativePaths: nameFilterRequestTooLarge
              ? []
              : nameFilterFiles.loading
                ? null
                : nameFilterFiles.files
          }
        : null,
    [
      hasNameFilter,
      nameFilterFiles.files,
      nameFilterFiles.loading,
      nameFilterFiles.operationOwner,
      nameFilterQuery,
      nameFilterRequestTooLarge
    ]
  )
  const nameMatches = useMemo(() => {
    if (!hasNameFilterQuery || !worktreePath) {
      return null
    }
    if (queryTooLarge) {
      return NO_NAME_MATCHES
    }
    if (loading) {
      return null
    }
    return findNameMatches({
      candidates,
      query,
      worktreePath,
      displayRootPath: displayRootPath ?? worktreePath,
      showDotfiles,
      limit: showAll ? null : previewLimit
    })
  }, [
    candidates,
    displayRootPath,
    hasNameFilterQuery,
    loading,
    previewLimit,
    query,
    queryTooLarge,
    showAll,
    showDotfiles,
    worktreePath
  ])
  const showAllNameMatches = useCallback(() => setShowAllQuery(query), [query])

  const nameQuerySkipped =
    hasNameFilterQuery && (queryTooLarge || nameFilterFiles.querySkipped === true)
  return {
    hasNameFilterQuery,
    nameFilterFiles,
    nameMatches,
    nameQuerySkipped,
    showingAllNames: showAll,
    showAllNameMatches
  }
}
