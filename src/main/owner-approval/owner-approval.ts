import { dialog, systemPreferences, type BrowserWindow } from 'electron'
import { translateMain } from '../i18n/main-i18n'
import { canConfirmInWindow } from '../plugins/consent/plugin-action-confirmation'

export type OwnerApprovalResult = 'approved' | 'denied' | 'unavailable' | 'timed-out'

const DEFAULT_TIMEOUT_MS = 5 * 60_000

let getWindow: (() => BrowserWindow | null) | null = null

/** Startup passes the main window getter; a host that never calls this (`orca serve`) has nobody to ask. */
export function configureOwnerApproval(deps: { getWindow: () => BrowserWindow | null }): void {
  getWindow = deps.getWindow
}

/**
 * Asks the person at the main window, then Touch ID where enrolled. Never auto-approves.
 * Why Touch ID: an agent driving the desktop (computer use) can click a sheet, not a fingerprint.
 * Linux, Windows and Macs without Touch ID get the sheet only.
 */
export async function requestOwnerApproval(input: {
  message: string
  detail: string
  confirmLabel: string
  touchIdReason: string
  timeoutMs?: number
  /** The requester went away: close the sheet unanswered. */
  signal?: AbortSignal
}): Promise<OwnerApprovalResult> {
  const window = getWindow?.() ?? null
  if (!canConfirmInWindow(window) || input.signal?.aborted) {
    return 'unavailable'
  }
  const timeout = AbortSignal.timeout(input.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout
  const { response } = await dialog.showMessageBox(window, {
    type: 'question',
    buttons: [input.confirmLabel, translateMain('ownerApproval.cancel', 'Cancel')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    message: input.message,
    detail: input.detail,
    signal
  })
  if (timeout.aborted) {
    return 'timed-out'
  }
  if (signal.aborted) {
    return 'unavailable'
  }
  if (response !== 0) {
    return 'denied'
  }
  // Lazy: startup imports this module, and the reauth check pulls the browser password graph.
  const { browserPasswordReauthMethod } =
    await import('../browser-passwords/browser-password-reauth')
  const method = await browserPasswordReauthMethod()
  if (method === 'none') {
    return 'approved'
  }
  // Enrolled but locked out or lid closed: refuse rather than fall back to the sheet alone.
  if (method !== 'touch-id') {
    return 'denied'
  }
  try {
    await systemPreferences.promptTouchID(input.touchIdReason)
  } catch {
    return 'denied'
  }
  return 'approved'
}
