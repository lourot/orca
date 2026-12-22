import type { BaseRefSearchResult } from '../../../../shared/repository/repo-types'
import { REPO_SEARCH_REFS_MAX_LIMIT } from '../../../../shared/git/refs/repo-search-limits'

let defaults: ReadonlyMap<string, string | null> = new Map()
let locals: ReadonlyMap<string, ReadonlySet<string>> = new Map()

/** Navigation keeps the last confirmed catalog while the sidebar is unmounted. */
export function readProjectBaseRefCatalog() {
  return { defaultBaseRefs: defaults, localBranchRefs: locals }
}

/** Slash-named locals require namespace proof; a remote alias wins the same bare spelling. */
export function unambiguousLocalBranches(
  refs: readonly BaseRefSearchResult[]
): ReadonlySet<string> {
  const names = new Set<string>()
  const remoteAliases = new Set<string>()
  if (refs.length >= REPO_SEARCH_REFS_MAX_LIMIT) {
    return names
  }
  for (const { refName, localBranchName } of refs) {
    if (refName.startsWith('refs/heads/')) {
      names.add(refName.slice(11))
    } else if (refName.startsWith('refs/remotes/')) {
      remoteAliases.add(refName.slice(13))
    } else if (refName !== localBranchName) {
      remoteAliases.add(refName)
    }
  }
  for (const alias of remoteAliases) {
    names.delete(alias)
  }
  return names
}

/** Replace immutable catalog inputs only when confirmed host facts change. */
export function updateProjectBaseRefCatalog(
  key: string,
  defaultBaseRef: string | null,
  branches: ReadonlySet<string>
): boolean {
  const previous = locals.get(key)
  if (
    defaults.has(key) &&
    defaults.get(key) === defaultBaseRef &&
    previous?.size === branches.size &&
    [...branches].every((branch) => previous.has(branch))
  ) {
    return false
  }
  defaults = new Map(defaults).set(key, defaultBaseRef)
  locals = new Map(locals).set(key, branches)
  return true
}
