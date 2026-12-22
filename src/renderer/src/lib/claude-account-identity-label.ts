import type { ClaudeManagedAccountSummary } from '../../../shared/agent-accounts/managed-account-types'
import { translate } from '@/i18n/i18n'

export function claudeSavedAccountPrimaryLabel(account: ClaudeManagedAccountSummary): string {
  const saved = account.addedAs ?? account
  return account.displayName ?? saved.organizationName ?? saved.email
}

export function claudeAccountIdentityLabel(account: {
  email: string
  organizationName?: string | null
}): string {
  return [account.organizationName?.trim(), account.email].filter(Boolean).join(' · ')
}

export function claudeAccountMismatchLabel(
  account: ClaudeManagedAccountSummary
): string | undefined {
  if (!account.addedAs) {
    return undefined
  }
  const actual = claudeAccountIdentityLabel(account)
  const expected = claudeAccountIdentityLabel(account.addedAs)
  if (
    account.organizationUnverified &&
    account.email.trim().toLowerCase() === account.addedAs.email.trim().toLowerCase()
  ) {
    return translate(
      'accounts.claude.organizationUnverified',
      'Claude did not report the organization. Expected {{expected}}.',
      { expected }
    )
  }
  return actual === expected
    ? translate(
        'accounts.claude.differentOrganization',
        'Signed in to a different Claude organization. Sign in again.'
      )
    : translate(
        'accounts.claude.loginMismatch',
        'Signed in as {{actual}}. Expected {{expected}}.',
        { actual, expected }
      )
}
