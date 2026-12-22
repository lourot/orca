import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { CrossWorktreeGroupHeading } from './CrossWorktreeGroupHeading'
import { CrossWorktreeSearchBar } from './CrossWorktreeSearchBar'

const noop = (): void => {}

export const outdated = defineFixture({
  width: 300,
  render: () => (
    <div className="bg-sidebar pb-2">
      <CrossWorktreeSearchBar
        scope="all-worktrees"
        onScopeChange={noop}
        stale
        onRefresh={noop}
        unavailableRootCount={1}
        untrackedRootCount={3}
      />
      <div className="px-2">
        <CrossWorktreeGroupHeading label="feature-login" detail="acme/orca" />
      </div>
    </div>
  )
})
