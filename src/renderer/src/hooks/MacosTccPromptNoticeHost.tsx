import React from 'react'
import { MacFolderAccessFixDialog } from '@/components/shared/MacFolderAccessFixDialog'
import { useMacosTccPromptNotice } from './useMacosTccPromptNotice'
import { useMacTccAttributionSeveredNotice } from './useMacTccAttributionSeveredNotice'
import { useTerminalPersistenceNotice } from './useTerminalPersistenceNotice'

const MacFolderAccessFixDialog = lazy(() =>
  import('@/components/shared/MacFolderAccessFixDialog').then((module) => ({
    default: module.MacFolderAccessFixDialog
  }))
)

export function MacosTccPromptNoticeHost(): React.JSX.Element | null {
  useMacosTccPromptNotice()
  // Why: severed daemon attribution only showed in Settings (#13594); toast the remedy at launch/focus.
  useMacTccAttributionSeveredNotice()
  // Not macOS-only; hosted here because this host is mounted for the app's whole lifetime.
  useTerminalPersistenceNotice()
  // Why here: the folder-access toast raises this dialog, and both must outlive any one screen.
  return hasOpenFix ? (
    <Suspense fallback={null}>
      <MacFolderAccessFixDialog />
    </Suspense>
  ) : null
}
