import {
  getClaudeOrganizationLabel,
  getManagedAccountInlineLabel
} from '../../../../shared/agent-accounts/managed-account-display-names'
import { translate } from '@/i18n/i18n'
import type { ClaudeRateLimitAccountsState } from '../../../../shared/managed-account-types'
import { claudeAccountIdentityLabel } from '../claude-account-identity-label'

/** Display label for a selected Claude account row; null is System default. */
export function getClaudeAccountLabel(
  state: Pick<ClaudeRateLimitAccountsState, 'accounts'>,
  accountId: string | null | undefined
): string {
  if (accountId == null) {
    return translate('accounts.claude.systemDefault', 'System default')
  }
  const account = state.accounts.find((row) => row.id === accountId)
  if (!account) {
    return translate('accounts.claude.unnamedAccount', 'Claude account')
  }
  const identity = claudeAccountIdentityLabel(account)
  return account.displayName ? `${account.displayName} · ${identity}` : identity
}
