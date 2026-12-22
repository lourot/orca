import type React from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type { FileSearchScope } from './cross-worktree-search-roots'

export type CrossWorktreeSearchBarProps = {
  scope: FileSearchScope
  onScopeChange: (scope: FileSearchScope) => void
  /** Files changed under a searched root since the shown results were committed. */
  stale: boolean
  onRefresh: () => void
  unavailableRootCount: number
  untrackedRootCount: number
}

function isFileSearchScope(value: string): value is FileSearchScope {
  return value === 'current' || value === 'all-primary' || value === 'all-worktrees'
}

/** Text search scope plus the outdated-results notice, above the combined search results. */
export function CrossWorktreeSearchBar({
  scope,
  onScopeChange,
  stale,
  onRefresh,
  unavailableRootCount,
  untrackedRootCount
}: CrossWorktreeSearchBarProps): React.JSX.Element {
  const t = useTranslate()
  const notes = [
    unavailableRootCount > 0
      ? t('fileSearch.unavailableRoots', '({{value0}} worktrees unavailable)', {
          value0: unavailableRootCount
        })
      : null,
    untrackedRootCount > 0
      ? t('fileSearch.untrackedRoots', "(changes in {{value0}} workspaces aren't tracked)", {
          value0: untrackedRootCount
        })
      : null
  ].filter((note) => note !== null)
  return (
    <div className="flex flex-col gap-1 px-2 pt-1" data-cross-worktree-search-bar="">
      <Select
        value={scope}
        onValueChange={(next) => isFileSearchScope(next) && onScopeChange(next)}
      >
        <SelectTrigger
          size="xs"
          aria-label={t('fileSearch.scope.label', 'Text search scope')}
          className="w-full"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="start">
          <SelectItem value="current">
            {t('fileSearch.scope.current', 'Current workspace')}
          </SelectItem>
          <SelectItem value="all-primary">
            {t('fileSearch.scope.allPrimary', 'All primary checkouts')}
          </SelectItem>
          <SelectItem value="all-worktrees">
            {t('fileSearch.scope.allWorktrees', 'All local worktrees')}
          </SelectItem>
        </SelectContent>
      </Select>
      {stale ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 text-2xs text-muted-foreground"
        >
          <span>{t('fileSearch.resultsOutdated', 'Results may be outdated')}</span>
          <Button variant="ghost" size="xs" onClick={onRefresh}>
            <RefreshCw />
            {t('fileSearch.refresh', 'Refresh')}
          </Button>
        </div>
      ) : null}
      {notes.length > 0 ? (
        <div className="text-2xs text-muted-foreground">{notes.join(' ')}</div>
      ) : null}
    </div>
  )
}
