import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import {
  activateBrowserPagePaletteResult,
  type BrowserPagePaletteActivationTarget
} from '@/lib/browser/palette/browser-page-palette-activation'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { openFileInBrowserTab } from '@/lib/browser/documents/file-preview'
import { requestBrowserFocus } from '../browser-pane/host-guest/input/browser-focus'
import type { BrowserAddressBarSuggestion } from '../browser-pane/assemble-chrome/address-bar/browser-address-bar-suggestions'
import { buildPaletteWorkspaces } from '@/lib/palette-workspaces'
import {
  findLocalWorkspaceForFilePath,
  findOpenPageForLocalFileRow,
  localFileRowPath
} from './browser-tabs-page-rows'

/** Switches to the page's workspace and tab, the same way Cmd+J does. */
export function jumpToBrowserPage(target: BrowserPagePaletteActivationTarget): void {
  const activation = activateBrowserPagePaletteResult(target)
  if (activation.status === 'blocked') {
    return
  }
  if (activation.status === 'failed') {
    toast.error(
      activation.reason === 'missing-page'
        ? translate(
            'auto.components.WorktreeJumpPalette.d7d496a451',
            'Browser page no longer exists'
          )
        : translate('auto.components.WorktreeJumpPalette.2c38630a01', 'Workspace no longer exists')
    )
    return
  }
  requestBrowserFocus({ pageId: activation.pageId, target: activation.focusTarget })
}

/**
 * Shows a local file from history: its open tab when there is one; otherwise a workspace document
 * reopens in its own workspace and a `file:` page in the local workspace whose folder holds it,
 * or the current one when none does.
 */
export function openLocalFileRow(row: BrowserAddressBarSuggestion): void {
  const state = useAppStore.getState()
  const open = findOpenPageForLocalFileRow(row, state.browserPagesByWorkspace)
  if (open) {
    jumpToBrowserPage(open)
    return
  }
  if (row.docLocation) {
    const { worktreeId, filePath } = row.docLocation
    if (activateAndRevealWorkspace(worktreeId, { providesInitialSurface: true }) === false) {
      return
    }
    const plan = openFileInBrowserTab({ filePath, worktreeId })
    if (plan.status === 'unsupported') {
      toast.error(plan.message)
    }
    return
  }
  const owner = findLocalWorkspaceForFilePath(
    localFileRowPath(row),
    buildPaletteWorkspaces(state),
    state.repos,
    state.activeWorktreeId
  )
  const worktreeId = owner?.worktreeId ?? state.activeWorktreeId
  if (!worktreeId) {
    toast.error(
      translate(
        'auto.components.browser-tabs.BrowserTabsPage.noWorkspace',
        'Open a workspace first to reopen this file in it.'
      )
    )
    return
  }
  const executionHostId =
    owner?.executionHostId ?? state.activeWorkspaceExecutionHostId ?? undefined
  if (
    activateAndRevealWorkspace(worktreeId, { providesInitialSurface: true, executionHostId }) ===
    false
  ) {
    return
  }
  useAppStore.getState().createBrowserTab(worktreeId, row.url, { title: row.title, activate: true })
}
