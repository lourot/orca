import { useEffect, useMemo, useRef } from 'react'
import { useAppStore } from '@/store'
import { collectWorkspaceTags } from '@/components/sidebar/workspace-tag-actions'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { assignWorktreeTagColors } from '../../../shared/worktree/worktree-tag-colors'

/** Saves a color for every tag Orca sees for the first time, wherever the tag came from. */
export function useWorktreeTagColorAssignment(): void {
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const folderWorkspaces = useAppStore(selectFolderWorkspaces)
  const settingsLoaded = useAppStore((state) => state.settings !== null)
  const assigned = useAppStore((state) => state.settings?.worktreeTagColors)
  const updateSettings = useAppStore((state) => state.updateSettings)
  // Why: a second pass before the first write lands must not pick other colors for the same tags.
  const pendingRef = useRef<Record<string, string>>({})

  const tags = useMemo(
    () =>
      collectWorkspaceTags([...Object.values(worktreesByRepo).flat(), ...folderWorkspaces]).map(
        (entry) => entry.tag
      ),
    [folderWorkspaces, worktreesByRepo]
  )

  useEffect(() => {
    if (!settingsLoaded) {
      return
    }
    const known = { ...assigned, ...pendingRef.current }
    const added = assignWorktreeTagColors(tags, known)
    if (Object.keys(added).length === 0) {
      return
    }
    pendingRef.current = { ...pendingRef.current, ...added }
    void updateSettings({ worktreeTagColors: { ...known, ...added } })
  }, [assigned, settingsLoaded, tags, updateSettings])
}
