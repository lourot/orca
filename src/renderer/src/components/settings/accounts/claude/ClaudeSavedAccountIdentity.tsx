import type { ClaudeManagedAccountSummary } from '../../../../../../shared/managed-account-types'
import {
  claudeAccountIdentityLabel,
  claudeAccountMismatchLabel,
  claudeSavedAccountPrimaryLabel
} from '@/lib/claude-account-identity-label'
import { translate } from '@/i18n/i18n'
import { formatAccountTimestamp } from '../scope/accounts-pane-runtime'

export function ClaudeSavedAccountIdentity({
  account,
  runtimeLabel,
  selected
}: {
  account: ClaudeManagedAccountSummary
  runtimeLabel: string
  selected: boolean
}): React.JSX.Element {
  const title = claudeSavedAccountPrimaryLabel(account)
  const mismatch = claudeAccountMismatchLabel(account)
  const detail =
    title === account.email
      ? null
      : title === account.organizationName
        ? account.email
        : claudeAccountIdentityLabel(account)
  return (
    <>
      <span className="min-w-0 break-words text-sm font-medium">{title}</span>
      {detail && !account.addedAs ? (
        <span className="break-words text-xs text-muted-foreground">{detail}</span>
      ) : null}
      {selected ? (
        <span className="text-xs text-muted-foreground">
          {translate('accounts.names.launchDefault', 'Default for new sessions')}
        </span>
      ) : null}
      <span className="text-xs text-muted-foreground">
        {runtimeLabel} · {formatAccountTimestamp(account.lastAuthenticatedAt)}
      </span>
      {mismatch ? (
        <span className="break-words text-xs text-destructive">{mismatch}</span>
      ) : account.needsSignIn ? (
        <span className="text-xs text-muted-foreground">
          {translate('accounts.claude.signInRequired', 'Sign in again to use this account')}
        </span>
      ) : null}
    </>
  )
}
