import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import {
  selectSidebarActivityWorkspaceKeys,
  sidebarActivityIdentity
} from '../../sidebar-activity-filter'

/**
 * Sidebar collapse state: the saved groups normally, a temporary set while the activity filter
 * is on, so revealing active workspaces never rewrites the saved expansion.
 */
export function useActivityScopedCollapse(
  repoMap: ReadonlyMap<string, Repo>,
  defaultHostId: ExecutionHostId
): {
  matchesActivity: ((worktree: Worktree) => boolean) | undefined
  collapsedGroups: Set<string>
  toggleGroup: (key: string) => void
  setCollapsedGroups: (keys: Set<string>) => void
  readCollapsedGroups: () => Set<string>
} {
  const savedCollapsedGroups = useAppStore((s) => s.collapsedGroups)
  const toggleSavedGroup = useAppStore((s) => s.toggleCollapsedGroup)
  const setSavedCollapsedGroups = useAppStore((s) => s.setCollapsedGroups)
  const activityWorkspaceKeys = useAppStore(selectSidebarActivityWorkspaceKeys)
  const activityOnly = activityWorkspaceKeys !== null
  const matchesActivity = useMemo(
    () =>
      activityWorkspaceKeys
        ? (worktree: Worktree) =>
            activityWorkspaceKeys.has(
              sidebarActivityIdentity(worktree, repoMap.get(worktree.repoId), defaultHostId)
            )
        : undefined,
    [activityWorkspaceKeys, repoMap, defaultHostId]
  )
  const [activityCollapsedGroups, setActivityCollapsedGroups] = useState<Set<string>>(
    () => new Set()
  )
  useEffect(() => {
    if (!activityOnly) {
      setActivityCollapsedGroups(new Set())
    }
  }, [activityOnly])
  const toggleGroup = useCallback(
    (key: string) => {
      if (!activityOnly) {
        return toggleSavedGroup(key)
      }
      setActivityCollapsedGroups((previous) => {
        const next = new Set(previous)
        if (next.has(key)) {
          next.delete(key)
        } else {
          next.add(key)
        }
        return next
      })
    },
    [activityOnly, toggleSavedGroup]
  )
  const setCollapsedGroups = useCallback(
    (keys: Set<string>) =>
      activityOnly ? setActivityCollapsedGroups(keys) : setSavedCollapsedGroups(keys),
    [activityOnly, setSavedCollapsedGroups]
  )
  const readCollapsedGroups = useCallback(
    () => (activityOnly ? activityCollapsedGroups : useAppStore.getState().collapsedGroups),
    [activityOnly, activityCollapsedGroups]
  )
  return {
    matchesActivity,
    collapsedGroups: activityOnly ? activityCollapsedGroups : savedCollapsedGroups,
    toggleGroup,
    setCollapsedGroups,
    readCollapsedGroups
  }
}
