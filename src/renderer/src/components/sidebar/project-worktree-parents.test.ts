import { describe, expect, it } from 'vitest'
import type { Worktree } from '../../../../shared/worktree/types'
import type { WorktreeLineage } from '../../../../shared/worktree/lineage-types'
import { getWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import { planSidebarRows } from '../../../../shared/sidebar-list/sidebar-row-plan'
import { selectVisibleSidebarWorktrees } from '../../../../shared/sidebar-list/selection/visible-worktrees'
import { NO_WORKSPACE_ROW_FILTERS } from '../../../../shared/workspace-view/workspace-row-filters'
import { getWorktreeRevealCollapsedGroupKeys } from './worktree-list/navigation/worktree-reveal-group-keys'
import {
  buildProjectWorktreeParents,
  projectBaseRefKey
} from '../../../../shared/sidebar-list/project-worktree-parents'
import { unambiguousLocalBranches } from './project-base-ref-catalog'
import { repo, worktree } from './worktree-list/grouping/worktree-list-groups-test-fixtures'

function row(id: string, overrides: Partial<Worktree> = {}): Worktree {
  return {
    ...worktree,
    id,
    instanceId: `${id}-instance`,
    branch: `refs/heads/${id}`,
    displayName: id,
    ...overrides
  }
}

const parent = row('parent', { isMainWorktree: true })
const other = row('other')
const child = row('child', { baseRef: 'parent' })
const lineage: WorktreeLineage = {
  worktreeId: child.id,
  worktreeInstanceId: 'child-instance',
  parentWorktreeId: other.id,
  parentWorktreeInstanceId: 'other-instance',
  origin: 'cli',
  capture: { source: 'terminal-context', confidence: 'inferred' },
  createdAt: 1
}
const explicitLineage: WorktreeLineage = {
  ...lineage,
  origin: 'manual',
  capture: { source: 'manual-action', confidence: 'explicit' }
}

function plan(rows: Worktree[], parents: ReadonlyMap<string, Worktree>) {
  return planSidebarRows({
    groupBy: 'repo',
    sortBy: 'smart',
    worktrees: rows,
    repoMap: new Map([[repo.id, repo]]),
    repos: [repo],
    prGroupOf: () => 'in-progress',
    workspaceStatuses: [],
    projectOrderBy: 'manual',
    lineageById: { child: lineage },
    worktreeMap: new Map(rows.map((entry) => [entry.id, entry])),
    nestLineage: true,
    projectParents: parents,
    projectGroups: [],
    placeholderRepoIds: new Set(),
    importedWorktreesByRepo: new Map(),
    newExternalWorktreesInboxByRepo: new Map(),
    pendingCreations: [],
    folderWorkspaces: [],
    defaultHostId: 'local',
    pinnedDisplayPolicy: 'single-location',
    filterRepoIds: []
  })
}

describe('project workspace parents', () => {
  it('uses the catalog owner for legacy local rows while another runtime is focused', () => {
    const parents = buildProjectWorktreeParents({
      worktrees: [{ ...child, baseRef: undefined }, parent],
      repos: [repo],
      lineageById: {},
      defaultHostId: 'runtime:elsewhere',
      defaultBaseRefs: new Map([[projectBaseRefKey('local', repo.id), 'parent']])
    })
    expect(parents.get('|child')?.id).toBe(parent.id)
  })

  it('requires local namespace proof for slash branches and rejects colliding remote aliases', () => {
    const names = unambiguousLocalBranches([
      { refName: 'refs/heads/feature/base', localBranchName: 'feature/base' },
      { refName: 'refs/heads/origin/main', localBranchName: 'origin/main' },
      { refName: 'refs/remotes/origin/main', localBranchName: 'main' }
    ])
    expect([...names]).toEqual(['feature/base'])
    for (const [baseRef, expected] of [
      ['feature/base', 'parent'],
      ['origin/main', undefined]
    ] as const) {
      const parents = buildProjectWorktreeParents({
        worktrees: [
          { ...child, baseRef },
          { ...parent, branch: `refs/heads/${baseRef}` }
        ],
        repos: [repo],
        lineageById: {},
        defaultHostId: 'local',
        localBranchRefs: new Map([[projectBaseRefKey('local', repo.id), names]])
      })
      expect(parents.get('|child')?.id).toBe(expected)
    }
  })

  it.each([
    {
      name: 'short local base wins over an inferred Orca parent',
      base: 'parent',
      expected: 'parent'
    },
    {
      name: 'qualified local base wins over an inferred Orca parent',
      base: 'refs/heads/parent',
      expected: 'parent'
    },
    { name: 'missing base uses Orca', base: 'missing', expected: 'other' },
    { name: 'remote shorthand stays distinct', base: 'origin/parent', expected: 'other' },
    {
      name: 'qualified remote stays distinct',
      base: 'refs/remotes/origin/parent',
      expected: 'other'
    },
    { name: 'self base uses Orca', base: 'child', expected: 'other' }
  ])('$name', ({ base, expected }) => {
    const parents = buildProjectWorktreeParents({
      worktrees: [child, other, parent].map((entry) =>
        entry.id === child.id ? { ...entry, baseRef: base } : entry
      ),
      repos: [repo],
      lineageById: { child: lineage },
      defaultHostId: 'local'
    })
    expect([...parents].map(([id, value]) => [id, value.id])).toEqual([['|child', expected]])
  })

  it.each(['parent', 'refs/heads/parent'])(
    'an explicit Orca parent wins over the followed local base %s',
    (base) => {
      const parents = buildProjectWorktreeParents({
        worktrees: [{ ...child, baseRef: base }, other, parent],
        repos: [repo],
        lineageById: { child: explicitLineage },
        defaultHostId: 'local'
      })
      expect([...parents].map(([id, value]) => [id, value.id])).toEqual([['|child', 'other']])
    }
  )

  it('falls back to the followed local base when the explicit parent is in another project section', () => {
    const parents = buildProjectWorktreeParents({
      worktrees: [child, { ...other, repoId: 'elsewhere' }, parent],
      repos: [repo, { ...repo, id: 'elsewhere' }],
      lineageById: { child: explicitLineage },
      defaultHostId: 'local'
    })
    expect(parents.get('|child')?.id).toBe(parent.id)
  })

  it.each(['project', 'default', 'commit-pin'] as const)(
    'uses the %s base when no moving worktree override applies',
    (source) => {
      const value = source === 'project' ? { ...repo, worktreeBaseRef: 'parent' } : repo
      const parents = buildProjectWorktreeParents({
        worktrees: [
          { ...child, baseRef: source === 'commit-pin' ? 'a'.repeat(40) : undefined },
          parent
        ],
        repos: [value],
        lineageById: {},
        defaultHostId: 'local',
        defaultBaseRefs: new Map([[projectBaseRefKey('local', repo.id), 'parent']])
      })
      expect(parents.get('|child')?.id).toBe('parent')
    }
  )

  it.each(['host', 'project', 'archive', 'ambiguous', 'stale'] as const)(
    'does not invent a parent across a %s boundary',
    (boundary) => {
      const changedParent = {
        ...parent,
        ...(boundary === 'host' ? { hostId: 'ssh:elsewhere' as const } : {}),
        ...(boundary === 'project' ? { repoId: 'another-repo' } : {}),
        ...(boundary === 'archive' ? { isArchived: true } : {})
      }
      const rows = [child, changedParent]
      if (boundary === 'ambiguous') {
        rows.push({ ...parent, id: 'duplicate-parent', instanceId: 'duplicate-instance' })
      }
      const parents = buildProjectWorktreeParents({
        worktrees: rows,
        repos: [repo, { ...repo, id: 'another-repo' }],
        lineageById:
          boundary === 'stale'
            ? {
                child: { ...lineage, parentWorktreeId: parent.id, parentWorktreeInstanceId: 'gone' }
              }
            : {},
        defaultHostId: 'local'
      })
      if (boundary === 'stale') {
        // The Git edge is valid independently of the stale Orca edge.
        expect(parents.get('|child')?.id).toBe(parent.id)
      } else {
        expect([...parents]).toEqual([])
      }
    }
  )

  it('keeps host copies independent even when their workspace and repo ids collide', () => {
    const rows = [child, parent].flatMap((entry) => [
      { ...entry, hostId: 'local' as const },
      { ...entry, hostId: 'ssh:elsewhere' as const }
    ])
    const parents = buildProjectWorktreeParents({
      worktrees: rows,
      repos: [repo, { ...repo, connectionId: 'elsewhere' }],
      lineageById: {},
      defaultHostId: 'local'
    })
    expect([...parents].map(([id, value]) => [id, getWorktreeHostIdentity(value)])).toEqual([
      ['local|child', 'local|parent'],
      ['ssh:elsewhere|child', 'ssh:elsewhere|parent']
    ])
  })

  it('keeps an Orca fallback in its own project even when its recorded parent is elsewhere', () => {
    const parents = buildProjectWorktreeParents({
      worktrees: [
        { ...child, baseRef: 'missing' },
        { ...other, repoId: 'elsewhere' }
      ],
      repos: [repo, { ...repo, id: 'elsewhere' }],
      lineageById: { child: lineage },
      defaultHostId: 'local'
    })
    expect([...parents]).toEqual([])
  })

  it('breaks mixed Git and Orca cycles without changing the records', () => {
    const rows = [child, { ...other, baseRef: 'child' }]
    const before = JSON.stringify({ rows, lineage })
    const parents = buildProjectWorktreeParents({
      worktrees: rows,
      repos: [repo],
      lineageById: { child: lineage },
      defaultHostId: 'local'
    })
    expect([...parents]).toEqual([])
    expect(JSON.stringify({ rows, lineage })).toBe(before)
  })

  it('emits each sorted subtree together and reveals its independent collapse keys', () => {
    const grandchild = row('grandchild', { baseRef: 'child' })
    const sibling = row('sibling', { baseRef: 'parent' })
    const rows = [grandchild, sibling, child, other, parent]
    const parents = buildProjectWorktreeParents({
      worktrees: rows,
      repos: [repo],
      lineageById: { child: lineage },
      defaultHostId: 'local'
    })
    const planned = plan(rows, parents)
    const items = planned.render(new Set()).filter((entry) => entry.type === 'item')
    expect(items.map((entry) => [entry.worktree.id, entry.depth])).toEqual([
      ['parent', 0],
      ['sibling', 1],
      ['child', 1],
      ['grandchild', 2],
      ['other', 0]
    ])
    expect(
      plan(rows, parents)
        .render(new Set(['lineage:parent']))
        .filter((entry) => entry.type === 'item')
    ).toHaveLength(5)
    const collapsed = new Set(['project-tree:|parent', 'project-tree:|child'])
    expect(
      planned
        .render(collapsed)
        .filter((entry) => entry.type === 'item')
        .map((entry) => entry.worktree.id)
    ).toEqual(['parent', 'other'])
    expect(
      getWorktreeRevealCollapsedGroupKeys({
        occurrencePlan: planned.occurrencePlan,
        worktree: grandchild,
        worktrees: rows,
        worktreeLineageById: {},
        repoMap: new Map([[repo.id, repo]]),
        defaultHostId: 'local',
        hostScopedGroups: false,
        collapsedGroups: collapsed,
        groupBy: 'repo',
        pinnedDisplayPolicy: 'single-location',
        prCache: null,
        workspaceStatuses: [],
        projectGroups: []
      })
    ).toEqual(['project-tree:|child', 'project-tree:|parent'])
  })

  it('retains Git ancestors of a filtered child while respecting project filters', () => {
    const parents = new Map([['|child', parent]])
    const visible = selectVisibleSidebarWorktrees({
      rows: [child, parent],
      ancestorByIdentity: new Map([
        ['|child', child],
        ['|parent', parent]
      ]),
      rankOf: () => 0,
      filters: NO_WORKSPACE_ROW_FILTERS,
      facts: {
        isArchived: () => false,
        isInHiddenProject: () => false,
        isProjectHidden: () => false,
        isFolderWorkspace: () => false,
        repoId: (entry) => entry.repoId,
        hostId: () => 'local',
        isOtherClient: () => false,
        isDefaultBranch: () => false,
        isAutomationCreated: () => false,
        isCliCreated: () => false,
        isDetachedHead: () => false,
        isMainWorktree: (entry) => entry.isMainWorktree,
        isSleeping: () => false
      },
      worktreeLineageById: {},
      filterRepoIds: [],
      displayParents: parents,
      matchesActivity: (entry) => entry.id === child.id
    })
    expect(visible.map((entry) => entry.id)).toEqual(['parent', 'child'])
  })

  it('retains the original Orca tree and collapse behavior inside Pinned', () => {
    const rows = [child, parent, { ...other, isPinned: true }]
    const parents = new Map([['|child', parent]])
    const items = plan(rows, parents)
      .render(new Set())
      .filter((entry) => entry.type === 'item')
    expect(items.map((entry) => [entry.sectionKey, entry.worktree.id, entry.depth])).toEqual([
      ['pinned', 'other', 0],
      ['pinned', 'child', 1],
      [`repo:${repo.id}`, 'parent', 0]
    ])
    expect(items[0]?.lineageGroupKey).toBe('lineage:other')
  })
})
