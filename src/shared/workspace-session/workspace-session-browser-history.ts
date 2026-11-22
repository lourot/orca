import { redactBrowserMetadata } from '../browser/browser-metadata-redaction'
import type { BrowserHistoryEntry } from '../browser/workspaces/browser-workspace-types'
import type { WorkspaceSessionState } from './workspace-session-state-types'
import { redactKagiSessionToken } from '../browser/navigation/browser-url'

export const MAX_BROWSER_HISTORY_ENTRIES = 1000
/** Local `file:` pages are capped separately so web browsing cannot evict them. */
export const MAX_LOCAL_FILE_HISTORY_ENTRIES = 400

/** True for a history key (see normalizeBrowserHistoryUrl) of a local `file:` page. */
export function isLocalFileHistoryUrl(normalizedUrl: string): boolean {
  return normalizedUrl.startsWith('file:')
}

export function normalizeBrowserHistoryUrl(url: string): string {
  try {
    const parsed = new URL(redactKagiSessionToken(url))
    parsed.hostname = parsed.hostname.toLowerCase()
    parsed.protocol = parsed.protocol.toLowerCase()
    let normalized = parsed.toString()
    if (normalized.endsWith('/')) {
      normalized = normalized.slice(0, -1)
    }
    return normalized
  } catch {
    return redactKagiSessionToken(url).toLowerCase()
  }
}

export function normalizeBrowserHistoryEntries(
  entries: readonly BrowserHistoryEntry[]
): BrowserHistoryEntry[] {
  const seen = new Set<string>()
  const normalizedEntries: BrowserHistoryEntry[] = []
  let webCount = 0
  let localFileCount = 0
  // Persisted history may be unordered; normalize only until both retained caps are filled.
  const candidates = [...entries].sort((a, b) => b.lastVisitedAt - a.lastVisitedAt)

  for (const candidate of candidates) {
    const entry = redactBrowserMetadata(candidate)
    const safeUrl = redactKagiSessionToken(entry.url)
    const key = normalizeBrowserHistoryUrl(safeUrl)
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    const isLocalFile = isLocalFileHistoryUrl(key)
    if (
      isLocalFile
        ? localFileCount >= MAX_LOCAL_FILE_HISTORY_ENTRIES
        : webCount >= MAX_BROWSER_HISTORY_ENTRIES
    ) {
      continue
    }
    if (isLocalFile) {
      localFileCount++
    } else {
      webCount++
    }
    normalizedEntries.push(
      entry.url === safeUrl && entry.normalizedUrl === key
        ? entry
        : { ...entry, url: safeUrl, normalizedUrl: key }
    )
    if (
      webCount >= MAX_BROWSER_HISTORY_ENTRIES &&
      localFileCount >= MAX_LOCAL_FILE_HISTORY_ENTRIES
    ) {
      break
    }
  }
  return normalizedEntries
}

export function pruneWorkspaceSessionBrowserHistory(
  session: WorkspaceSessionState
): WorkspaceSessionState {
  if (!session.browserUrlHistory) {
    return session
  }
  const browserUrlHistory = normalizeBrowserHistoryEntries(session.browserUrlHistory)
  if (
    browserUrlHistory.length === session.browserUrlHistory.length &&
    browserUrlHistory.every((entry, index) => entry === session.browserUrlHistory?.[index])
  ) {
    return session
  }
  return { ...session, browserUrlHistory }
}
