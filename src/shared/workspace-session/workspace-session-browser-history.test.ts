import { describe, expect, it } from 'vitest'
import { getDefaultWorkspaceSession } from '../constants'
import {
  MAX_BROWSER_HISTORY_ENTRIES,
  MAX_LOCAL_FILE_HISTORY_ENTRIES,
  normalizeBrowserHistoryEntries,
  pruneWorkspaceSessionBrowserHistory
} from './workspace-session-browser-history'

function historyEntry(url: string, lastVisitedAt: number) {
  return { url, normalizedUrl: url, title: url, lastVisitedAt, visitCount: 1 }
}

describe('normalizeBrowserHistoryEntries', () => {
  it('keeps older local file pages when newer web pages exceed the web cap', () => {
    const files = Array.from({ length: 5 }, (_, i) => historyEntry(`file:///tmp/a${i}.html`, i))
    const web = Array.from({ length: 1100 }, (_, i) =>
      historyEntry(`https://example.com/${i}`, 1000 + i)
    )

    const normalized = normalizeBrowserHistoryEntries([...web, ...files])

    expect(normalized.filter((e) => e.url.startsWith('file:'))).toHaveLength(5)
    expect(normalized.filter((e) => e.url.startsWith('https:'))).toHaveLength(
      MAX_BROWSER_HISTORY_ENTRIES
    )
    const visitTimes = normalized.map((e) => e.lastVisitedAt)
    expect(visitTimes).toEqual(visitTimes.toSorted((a, b) => b - a))
  })

  it('trims local file pages to their own cap without evicting web pages', () => {
    const files = Array.from({ length: 450 }, (_, i) =>
      historyEntry(`file:///tmp/f${i}.html`, 1000 + i)
    )
    const web = Array.from({ length: 3 }, (_, i) => historyEntry(`https://example.com/${i}`, i))

    const normalized = normalizeBrowserHistoryEntries([...files, ...web])

    const kept = normalized.filter((e) => e.url.startsWith('file:'))
    expect(kept).toHaveLength(MAX_LOCAL_FILE_HISTORY_ENTRIES)
    expect(kept.at(-1)?.url).toBe('file:///tmp/f50.html')
    expect(normalized.filter((e) => e.url.startsWith('https:'))).toHaveLength(3)
  })

  it('keeps the most recently visited entries when oversized history is not pre-sorted', () => {
    const history = Array.from({ length: 1500 }, (_, index) => ({
      url: `https://example.com/${index}`,
      normalizedUrl: `https://example.com/${index}`,
      title: `Example ${index}`,
      lastVisitedAt: index,
      visitCount: 1
    }))

    const normalized = normalizeBrowserHistoryEntries(history)

    expect(normalized).toHaveLength(MAX_BROWSER_HISTORY_ENTRIES)
    expect(normalized[0]?.url).toBe('https://example.com/1499')
    expect(normalized.at(-1)?.url).toBe('https://example.com/500')
  })

  it('preserves the session on repeated normalization while still repairing and deduplicating history', () => {
    const entry = {
      url: 'https://example.com/page',
      normalizedUrl: 'https://example.com/page',
      title: 'Page',
      lastVisitedAt: 1,
      visitCount: 1
    }
    const session = { ...getDefaultWorkspaceSession(), browserUrlHistory: [entry] }
    for (let i = 0; i < 100; i++) {
      expect(pruneWorkspaceSessionBrowserHistory(session)).toBe(session)
    }
    const repaired = normalizeBrowserHistoryEntries([
      { ...entry, normalizedUrl: 'incorrect', lastVisitedAt: 3 },
      { ...entry, lastVisitedAt: 2 }
    ])
    expect(repaired).toEqual([{ ...entry, lastVisitedAt: 3 }])
    expect(
      normalizeBrowserHistoryEntries([{ ...entry, url: 'https://EXAMPLE.com/page' }])[0]
        .normalizedUrl
    ).toBe(entry.normalizedUrl)
  })
})
