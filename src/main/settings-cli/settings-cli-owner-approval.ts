// @protected-copy: a plugin language pack must not reword what the owner is asked to approve.
import { translateMain } from '../i18n/main-i18n'
import { requestOwnerApproval, type OwnerApprovalResult } from '../owner-approval/owner-approval'

const SHOWN_VALUE_MAX_LENGTH = 300

// One sheet at a time on this host, so an agent cannot stack requests.
let pendingRequest = false

function shownValue(value: unknown): string {
  if (value === undefined) {
    return translateMain('settingsCli.ownerApproval.notSet', '(not set)')
  }
  const text = JSON.stringify(value) ?? String(value)
  return text.length > SHOWN_VALUE_MAX_LENGTH
    ? `${text.slice(0, SHOWN_VALUE_MAX_LENGTH - 1)}…`
    : text
}

/** Asks the owner to approve one owner-tier settings change; `busy` while another request waits. */
export async function requestSettingsOwnerApproval(input: {
  setting: string
  from: unknown
  to: unknown
  signal?: AbortSignal
}): Promise<OwnerApprovalResult | 'busy'> {
  if (pendingRequest) {
    return 'busy'
  }
  pendingRequest = true
  try {
    return await requestOwnerApproval({
      message: translateMain(
        'settingsCli.ownerApproval.message',
        'An agent asks to change an Orca setting'
      ),
      detail: translateMain(
        'settingsCli.ownerApproval.detail',
        '{{setting}}: {{from}} → {{to}}. Approve only a change you asked for.',
        { setting: input.setting, from: shownValue(input.from), to: shownValue(input.to) }
      ),
      confirmLabel: translateMain('settingsCli.ownerApproval.confirm', 'Change'),
      touchIdReason: translateMain(
        'settingsCli.ownerApproval.touchIdReason',
        'change the Orca setting {{setting}}',
        { setting: input.setting }
      ),
      signal: input.signal
    })
  } finally {
    pendingRequest = false
  }
}
