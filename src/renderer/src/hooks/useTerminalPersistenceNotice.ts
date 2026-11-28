import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { openTerminalManageSessions } from '@/components/settings/terminal/session-management/open-terminal-manage-sessions'
import { freshTerminalPersistenceCopy } from '@/components/settings/TerminalPersistenceNotice'
import { useUiLocaleReady } from './use-ui-locale-ready'

const TERMINAL_PERSISTENCE_NOTICE_ID = 'terminal-persistence-lost'

/**
 * Warn once per session when new terminals run in-process: the daemon fallback is otherwise only a
 * console line, and a later renderer reload silently kills those terminals' agents.
 */
export function useTerminalPersistenceNotice(): void {
  const localeReady = useUiLocaleReady()
  const toastedThisSession = useRef(false)

  useEffect(() => {
    const freshTerminalPersistence = window.api?.pty?.management?.freshTerminalPersistence
    if (!localeReady || !freshTerminalPersistence) {
      return
    }
    const check = async (): Promise<void> => {
      try {
        const { persistent, canRestartDaemon } = await freshTerminalPersistence()
        if (persistent) {
          if (toastedThisSession.current) {
            toast.dismiss(TERMINAL_PERSISTENCE_NOTICE_ID)
          }
          return
        }
        if (toastedThisSession.current) {
          return
        }
        toastedThisSession.current = true
        const copy = freshTerminalPersistenceCopy(canRestartDaemon)
        toast.warning(copy.title, {
          id: TERMINAL_PERSISTENCE_NOTICE_ID,
          description: copy.description,
          duration: Infinity,
          ...(canRestartDaemon
            ? {
                action: {
                  label: translate(
                    'auto.hooks.useTerminalPersistenceNotice.openManageSessions',
                    'Open Manage Sessions'
                  ),
                  onClick: openTerminalManageSessions
                }
              }
            : {}),
          cancel: {
            label: translate('auto.hooks.useTerminalPersistenceNotice.dismiss', 'Dismiss'),
            onClick: () => {}
          }
        })
      } catch {
        // A later focus retries.
      }
    }
    void check()
    const onFocus = (): void => {
      void check()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [localeReady])
}
