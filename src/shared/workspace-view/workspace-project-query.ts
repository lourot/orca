import { isWorktreePaletteQueryTooLarge } from '../palette-match/worktree-palette-query-bounds'
import type { ExecutionHostId } from '../execution-host/execution-host'
import {
  getRepoDisplayLabelKey,
  getRepoDisplayLabelsByPath
} from '../repository/appearance/repo-display-labels'
import { normalizeWorktreeTags } from '../worktree/worktree-tags'

// Whitespace is dropped so `aisetup` finds the tag `AI setup`.
function normalizeSearchText(text: string): string {
  return text.replace(/\\/g, '/').replace(/\s+/g, '').toLowerCase()
}

// The sidebar's two filter fields share one string; an <input> cannot hold a newline.
const ALTERNATIVE_SEPARATOR = '\n'

/** The two sidebar filter fields' texts, from the stored query. */
export function splitWorkspaceProjectQuery(query: string): [first: string, second: string] {
  const index = query.indexOf(ALTERNATIVE_SEPARATOR)
  return index === -1 ? [query, ''] : [query.slice(0, index), query.slice(index + 1)]
}

/** The stored query for the two sidebar filter fields; an empty first field keeps the second in place. */
export function joinWorkspaceProjectQuery(first: string, second: string): string {
  return second === '' ? first : `${first}${ALTERNATIVE_SEPARATOR}${second}`
}

/**
 * Builds the sidebar's typed filter once per pass; null when the query filters nothing
 * (blank, or over the palette byte bound so an accidental paste cannot blank the sidebar).
 * The query holds newline-separated alternatives, combined with OR. A workspace matches when its
 * project header text (`acme/orca`), one of its manual tags or its title contains an alternative,
 * ignoring case and whitespace.
 */
export function buildWorkspaceProjectQueryPredicate(
  query: string
):
  | ((
      projectLabel: string | null,
      tags: readonly string[] | undefined,
      title: string | null
    ) => boolean)
  | null {
  if (isWorktreePaletteQueryTooLarge(query)) {
    return null
  }
  // Split before normalizing: normalizing strips the newline separator.
  const needles = query
    .split(ALTERNATIVE_SEPARATOR)
    .map(normalizeSearchText)
    .filter((needle) => needle !== '')
  if (needles.length === 0) {
    return null
  }
  const contains = (text: string | null): boolean => {
    if (text === null) {
      return false
    }
    const haystack = normalizeSearchText(text)
    return needles.some((needle) => haystack.includes(needle))
  }
  return (projectLabel, tags, title) =>
    contains(projectLabel) || contains(title) || normalizeWorktreeTags(tags).some(contains)
}

type ProjectHeaderRepo = {
  id: string
  path: string
  displayName: string
  connectionId?: string | null
  executionHostId?: ExecutionHostId | null
}

/** Each project's header text as the project-grouped sidebar renders it (`acme/orca`), by repo id. */
export function getProjectHeaderLabelsByRepoId(
  repos: Iterable<ProjectHeaderRepo>
): Map<string, string> {
  const list = [...repos]
  const labelsByPath = getRepoDisplayLabelsByPath(list, { minDepth: 2 })
  return new Map(
    list.map((repo) => [
      repo.id,
      labelsByPath.get(getRepoDisplayLabelKey(repo)) ?? repo.displayName
    ])
  )
}
