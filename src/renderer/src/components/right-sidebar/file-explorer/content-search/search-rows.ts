import type {
  SearchFileResult,
  SearchMatch,
  SearchResult
} from '../../../../../../shared/file-search/code-search-types'
import type { FileSearchResultOwner } from '@/lib/files/search/file-search-result-owner'

export type SearchRow =
  | {
      type: 'file'
      fileResult: SearchFileResult
      collapsed: boolean
      /** Set on cross-worktree rows, whose matches open in their own worktree. */
      owner?: FileSearchResultOwner
    }
  | {
      type: 'match'
      fileResult: SearchFileResult
      match: SearchMatch
      matchIndex: number
      owner?: FileSearchResultOwner
    }
  /** Worktree heading of a cross-worktree result group. */
  | { type: 'scope'; id: string; label: string; detail: string }

export function buildSearchRows(
  results: SearchResult | null,
  collapsedFiles: ReadonlySet<string>
): SearchRow[] {
  if (!results) {
    return []
  }

  // Keep the summary outside virtualization as a fixed header while results scroll.
  const rows: SearchRow[] = []

  for (const fileResult of results.files) {
    const collapsed = collapsedFiles.has(fileResult.filePath)
    rows.push({ type: 'file', fileResult, collapsed })

    // Flatten for virtualization; mounting every ripgrep match at once froze the renderer.
    if (collapsed) {
      continue
    }

    for (const [matchIndex, match] of fileResult.matches.entries()) {
      rows.push({
        type: 'match',
        fileResult,
        match,
        matchIndex
      })
    }
  }

  return rows
}
