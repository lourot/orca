import { useCallback, useEffect, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { translate } from '@/i18n/i18n'

export type FreshTerminalPersistence = { persistent: boolean; canRestartDaemon: boolean }

/** Polls on focus: daemon startup can still finish, and a restart can repair it, without a remount. */
export function useFreshTerminalPersistence(refreshRevision = 0): FreshTerminalPersistence | null {
  const [state, setState] = useState<FreshTerminalPersistence | null>(null)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setState(await window.api.pty.management.freshTerminalPersistence())
    } catch {
      setState(null)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onFocus = (): void => {
      void refresh()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh, refreshRevision])

  return state
}

/** Shared by this row and the launch toast so both name the same remedy. */
export function freshTerminalPersistenceCopy(canRestartDaemon: boolean): {
  title: string
  description: string
} {
  return {
    title: translate(
      'auto.components.settings.TerminalPersistenceNotice.title',
      'New terminals close when Orca reloads'
    ),
    description: canRestartDaemon
      ? translate(
          'auto.components.settings.TerminalPersistenceNotice.restartDaemon',
          'The terminal daemon can’t start new terminals, so terminals opened now run inside Orca and close when it reloads or quits. Restart the daemon from Manage Sessions to fix this; running terminal sessions will close.'
        )
      : translate(
          'auto.components.settings.TerminalPersistenceNotice.restartOrca',
          'The terminal daemon didn’t start, so terminals opened now run inside Orca and close when it reloads or quits. Restart Orca to fix this.'
        )
  }
}

export function TerminalPersistenceNotice(props: {
  /** Increment after a daemon restart so the state is re-checked. */
  refreshRevision?: number
}): React.JSX.Element | null {
  const state = useFreshTerminalPersistence(props.refreshRevision)

  if (!state || state.persistent) {
    return null
  }
  const copy = freshTerminalPersistenceCopy(state.canRestartDaemon)

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-lg border border-status-warning-border bg-status-warning-background px-4 py-3 text-status-warning"
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-medium">{copy.title}</p>
        <p className="text-xs leading-snug">{copy.description}</p>
      </div>
    </div>
  )
}
