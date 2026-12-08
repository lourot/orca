import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { FileExplorerNameFilter } from '../panel/FileExplorerNameFilter'
import { SearchFilters } from './SearchFilters'

function NamesStrip({
  includePattern,
  excludePattern
}: {
  includePattern: string
  excludePattern: string
}): React.JSX.Element {
  return (
    <div className="bg-background px-2 py-2 text-foreground">
      <div className="relative min-h-8">
        <FileExplorerNameFilter query="index" onQueryChange={() => {}} onClear={() => {}} />
        <SearchFilters
          includePattern={includePattern}
          excludePattern={excludePattern}
          onIncludeChange={() => {}}
          onExcludeChange={() => {}}
          showInclude={false}
        />
      </div>
    </div>
  )
}

export const contentsWithBothPatterns = defineFixture({
  width: 300,
  render: () => (
    <div className="bg-background px-2 py-2 text-foreground">
      <SearchFilters
        includePattern="src/**"
        excludePattern="node_modules, dist/**"
        onIncludeChange={() => {}}
        onExcludeChange={() => {}}
      />
    </div>
  )
})

export const namesCollapsed = defineFixture({
  width: 300,
  render: () => <NamesStrip includePattern="" excludePattern="" />
})

/** A Find in Folder include stays set but does not apply to names, so the badge counts 1. */
export const namesWithExcludeAndHiddenInclude = defineFixture({
  width: 300,
  render: () => <NamesStrip includePattern="src/**" excludePattern="node_modules, dist/**" />
})
