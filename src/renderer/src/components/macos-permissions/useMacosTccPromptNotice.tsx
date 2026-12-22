import { useEffect } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { useUiLocaleReady } from '@/hooks/use-ui-locale-ready'
import { FullDiskAccessNudgeToast } from '@/components/macos-permissions/FullDiskAccessNudgeToast'
import { FULL_DISK_ACCESS_SETTINGS_TARGET_ID } from '@/components/settings/navigation/settings-navigation-types'
import {
  dismissMacosTccPromptNotice,
  subscribeToMacosTccPromptNotice
} from './macos-tcc-prompt-notice-subscription'

/**
 * Shows the Full Disk Access hint after macOS raises a consent dialog naming
 * Orca (#9756). Users who never see one never see this.
 */
export function useMacosTccPromptNotice(): void {
  const openSettingsPage = useAppStore((s) => s.openSettingsPage)
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)
  const localeReady = useUiLocaleReady()

  useEffect(() => {
    if (!localeReady) {
      return
    }
    return subscribeToMacosTccPromptNotice(
      window.api?.macosTccPrompts,
      ({ promptCount }, acknowledge) => {
        toast.custom(
          (toastId) => (
            <FullDiskAccessNudgeToast
              promptCount={promptCount}
              onClose={() => toast.dismiss(toastId)}
              onEnable={() => {
                acknowledge()
                openSettingsPage()
                openSettingsTarget({
                  pane: 'developer-permissions',
                  repoId: null,
                  sectionId: FULL_DISK_ACCESS_SETTINGS_TARGET_ID
                })
                toast.dismiss(toastId)
              }}
              onDontShowAgain={() => {
                void dismissMacosTccPromptNotice(window.api?.macosTccPrompts)
                toast.dismiss(toastId)
              }}
            />
          ),
          {
            duration: Infinity,
            closeButton: false,
            unstyled: true,
            onDismiss: acknowledge
          }
        )
      }
    )
  }, [localeReady, openSettingsPage, openSettingsTarget])
}
