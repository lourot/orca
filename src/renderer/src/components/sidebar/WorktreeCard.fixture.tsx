import { defineFixture } from '../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../shared/constants'
import { makeRepo, makeWorktree } from '../worktree-jump/worktree-jump-palette-test-fixtures'
import WorktreeCard from './workspace-card/surface/WorktreeCard'

const repo = makeRepo()
const worktree = makeWorktree('fixture-base-divergence', 'Feature work', {
  branch: 'feature/current-branch'
})

/** Shows count combinations and truncation in the actual sidebar card. */
function renderCards() {
  return (
    <div className="flex flex-col gap-2 bg-sidebar p-2 text-sidebar-foreground">
      {[
        { baseRef: 'main', ahead: 2, behind: 1 },
        { baseRef: 'main', ahead: 2, behind: 0 },
        { baseRef: 'main', ahead: 0, behind: 1 },
        { baseRef: 'feature/a-parent-branch-with-a-very-long-name', ahead: 123, behind: 45 },
        { baseRef: 'main', ahead: 0, behind: 0 }
      ].map((baseDivergence, index) => (
        <WorktreeCard
          key={`${baseDivergence.baseRef}-${baseDivergence.ahead}-${baseDivergence.behind}`}
          worktree={{ ...worktree, id: `${worktree.id}-${index}` }}
          repo={repo}
          isActive={false}
          hideRepoBadge={index === 3}
          baseDivergence={baseDivergence}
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
