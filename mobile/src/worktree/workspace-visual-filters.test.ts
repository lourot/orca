import { describe, it, expect } from 'vitest'
import { liveRow } from '../host-screen/host-sidebar-feed.test-fixture'
import { filterMobileSections, noVisualFilters } from './workspace-visual-filters'

describe('mobile workspace filters', () => {
  it('qualifies the whole project before search, independently for same-id hosts and archived colors', () => {
    const sibling = liveRow({ worktreeId: 'plain', hostId: 'local' })
    const peer = liveRow({ ...sibling, hostId: 'ssh:other' })
    const rows = [
      sibling,
      peer,
      liveRow({ worktreeId: 'tag', colorTag: '#abc' }),
      liveRow({ worktreeId: 'old', hostId: 'ssh:other', isArchived: true, colorTag: '#fff' })
    ]
    const section = {
      key: 'all',
      title: 'All',
      data: [sibling, peer].map((row) => ({ row, view: {} }))
    }
    expect(
      filterMobileSections(
        [section],
        rows,
        { ...noVisualFilters, coloredProjects: true },
        new Map()
      )[0]?.data.map((item) => item.row.hostId)
    ).toEqual(['local'])
  })
  it('retains the parent of a live matching child and drops idle or differently colored siblings', () => {
    const rows = [
      liveRow({ worktreeId: 'parent' }),
      liveRow({ worktreeId: 'child', colorTag: '#ABC', status: 'working' }),
      liveRow({ worktreeId: 'idle', colorTag: '#abc' }),
      liveRow({ worktreeId: 'other', colorTag: '#fff', status: 'working' })
    ]
    const section = {
      key: 'a',
      title: 'A',
      data: rows.map((row, i) => ({ row, view: { lineageDepth: i ? 1 : 0 } }))
    }
    expect(
      filterMobileSections(
        [section],
        rows,
        { ...noVisualFilters, colors: ['#aabbcc'], activeAgents: true },
        new Map()
      )[0]?.data.map((item) => item.row.worktreeId)
    ).toEqual(['parent', 'child'])
  })
})
