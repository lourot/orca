import { defineFixture } from '../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { makeRepo, makeWorktree } from '../worktree-jump/worktree-jump-palette-test-fixtures'
import WorktreeCard from './workspace-card/surface/WorktreeCard'

const repo = makeRepo()
const worktree = makeWorktree('fixture-base-divergence', 'Feature work', {
  branch: 'feature/current-branch'
})

const upstream = (ahead: number, behind: number, branch = 'feature/current-branch') => ({
  hasUpstream: true,
  upstreamName: `origin/${branch}`,
  ahead,
  behind
})

/** Shows base and remote count combinations and truncation in the actual sidebar card. */
function renderCards() {
  return (
    <div className="flex flex-col gap-2 bg-sidebar p-2 text-sidebar-foreground">
      {[
        { base: { baseRef: 'main', ahead: 2, behind: 1 }, upstream: upstream(1, 0) },
        { base: { baseRef: 'main', ahead: 2, behind: 0 }, upstream: upstream(0, 3) },
        { base: { baseRef: 'main', ahead: 0, behind: 1 }, upstream: undefined },
        {
          base: {
            baseRef: 'feature/a-parent-branch-with-a-very-long-name',
            ahead: 123,
            behind: 45
          },
          upstream: upstream(7, 12, 'feature/a-remote-branch-with-an-even-longer-name')
        },
        { base: { baseRef: 'main', ahead: 0, behind: 0 }, upstream: upstream(2, 0) }
      ].map(({ base, upstream: upstreamStatus }, index) => (
        <WorktreeCard
          key={`${base.baseRef}-${base.ahead}-${base.behind}`}
          worktree={{ ...worktree, id: `${worktree.id}-${index}` }}
          repo={repo}
          isActive={false}
          hideRepoBadge={index === 3}
          baseDivergence={base}
          upstreamStatus={upstreamStatus}
        />
      ))}
    </div>
  )
}

export const baseDivergence = defineFixture({
  width: 320,
  store: { repos: [repo], settings: getDefaultSettings('/fixture') },
  render: renderCards
})

export const narrowBaseDivergence = defineFixture({
  ...baseDivergence,
  width: 220
})

export const compactBaseDivergence = defineFixture({
  ...baseDivergence,
  store: {
    repos: [repo],
    settings: { ...getDefaultSettings('/fixture'), compactWorktreeCards: true }
  }
})

export const newStyleBaseDivergence = defineFixture({
  ...baseDivergence,
  store: {
    repos: [repo],
    settings: { ...getDefaultSettings('/fixture'), experimentalNewWorktreeCardStyle: true }
  }
})
