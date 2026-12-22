import { useEffect, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { hasInteractiveActiveGitStatusConsumer } from '@/app-shell/platform/passive-macos-app-data-access'
import { isWindowVisible } from '@/lib/window-activity/window-visibility-interval'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { isFileChangeUnderRoot } from '@/lib/worktree-file-change-filter'
import type {
  ActiveRightSidebarTab,
  RightSidebarExplorerView
} from '../../../../../../shared/ui-chrome/ui-chrome-types'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  ORCA_WORKTREE_FILE_CHANGE_EVENT,
  type WorktreeFileChangeEventDetail
} from '@/runtime/files/watching/worktree-file-change-event'

const WATCH_REFRESH_DEBOUNCE_MS = 125

type UseGitStatusFileWatchRefreshParams = {
  activeConnectionId: string | null
  activeRepoSupportsGit: boolean
  activeWorktreeId: string | null
  runtimeEnvironmentId?: string | null
  enabled: boolean
  fetchStatus: () => void
  gitStatusHugeByWorktree: Record<string, unknown> | undefined
  isConnectionReady: (connectionId: string | null | undefined) => boolean
  openFiles: OpenFile[]
  /** A section scoped to its own owner mounts only while shown, so it needs no sidebar consumer. */
  ownerScoped: boolean
  rightSidebarExplorerView?: RightSidebarExplorerView
  rightSidebarOpen: boolean
  worktreePath: string | null
}

export function useGitStatusFileWatchRefresh({
  runtimeEnvironmentId,
  activeConnectionId,
  activeRepoSupportsGit,
  activeWorktreeId,
  enabled,
  fetchStatus,
  gitStatusHugeByWorktree,
  isConnectionReady,
  openFiles,
  ownerScoped,
  rightSidebarExplorerView,
  rightSidebarOpen,
  worktreePath
}: UseGitStatusFileWatchRefreshParams): void {
  // The stored tab can be hidden for this workspace while another tab renders in its place.
  const shownTab = useAppStore((state) => state.rightSidebarEffectiveTab ?? state.rightSidebarTab)
  const activeRuntimeEnvironmentId = useAppStore((state) =>
    runtimeEnvironmentId !== undefined
      ? runtimeEnvironmentId
      : runtimeEnvironmentIdOrLocalUnlessTwin(state, activeWorktreeId)
  )
  const fetchStatusRef = useRef(fetchStatus)
  fetchStatusRef.current = fetchStatus
  const shouldSubscribe = shouldSubscribeGitStatusFileWatchRefresh({
    enabled,
    ownerScoped,
    activeWorktreeId,
    worktreePath,
    activeRepoSupportsGit,
    connectionReady: isConnectionReady(activeConnectionId),
    huge: !!activeWorktreeId && !!gitStatusHugeByWorktree?.[activeWorktreeId],
    rightSidebarOpen,
    shownTab,
    rightSidebarExplorerView,
    openFiles
  })

  useEffect(() => {
    if (!shouldSubscribe || !worktreePath) {
      return
    }

    let refreshTimer: ReturnType<typeof setTimeout> | null = null

    const scheduleRefresh = (): void => {
      if (!isWindowVisible()) {
        return
      }
      // Nudge once per atomic-write burst; never delay an armed nudge or continuous agent writes could starve refresh.
      if (refreshTimer) {
        return
      }
      refreshTimer = setTimeout(() => {
        refreshTimer = null
        if (!isWindowVisible()) {
          return
        }
        fetchStatusRef.current()
      }, WATCH_REFRESH_DEBOUNCE_MS)
    }
    const handleFsChanged = (event: Event): void => {
      const detail = (event as CustomEvent<WorktreeFileChangeEventDetail>).detail
      if (!detail) {
        return
      }
      if ((detail.runtimeEnvironmentId ?? null) !== (activeRuntimeEnvironmentId ?? null)) {
        return
      }
      const { payload } = detail
      if (isFileChangeUnderRoot(payload, worktreePath)) {
        scheduleRefresh()
      }
    }
    window.addEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, handleFsChanged as EventListener)

    return () => {
      if (refreshTimer) {
        clearTimeout(refreshTimer)
      }
      window.removeEventListener(ORCA_WORKTREE_FILE_CHANGE_EVENT, handleFsChanged as EventListener)
    }
  }, [activeRuntimeEnvironmentId, shouldSubscribe, worktreePath])
}
