import { RefreshCw, Trash2 } from 'lucide-react'
import type { CodexRateLimitAccountsState } from '../../../../../../shared/agent-accounts/managed-account-types'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { getCodexAccountDisplayDetail } from '../../../../../../shared/agent-accounts/codex-account-display-label'
import { selectCodexProviderAccount } from '@/runtime/provider-accounts/observations/runtime-provider-account-selection'
import { signInCodexAccountOnHost } from '@/runtime/provider-accounts/sign-in/runtime-host-account-sign-in-client'
import { getCodexAccountAuthWarning } from '../../../../../../shared/agent-accounts/codex/codex-account-auth-warning'
import {
  getProviderAccountRuntime,
  providerAccountIsActiveInView
} from '../../../provider-accounts/provider-account-visibility'
import {
  formatAccountTimestamp,
  getCodexAccountRuntimeLabel,
  joinAccountDetails
} from '../scope/accounts-pane-runtime'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'
import { SavedAccountRenameButton } from '../SavedAccountRenameButton'

export function renderCodexAccountRow(
  account: CodexRateLimitAccountsState['accounts'][number],
  model: AccountsPaneSectionModel,
  t: Translate = translate,
  intlLocale?: string,
  orderHandle?: React.ReactNode
): React.JSX.Element {
  const {
    accountRuntime,
    accountRuntimeUnavailable,
    accountVisibilityOptions,
    activeCodexAccountId,
    codexAccountUsage,
    codexAccounts,
    codexAction,
    codexRateLimits,
    codexRateLimitTarget,
    isRemoteAccountScope,
    runCodexAccountAction,
    setRemoveCodexTarget,
    setRenameTarget,
    accountOwner
  } = model
  const isActive = providerAccountIsActiveInView(
    account,
    codexAccounts,
    accountRuntime,
    accountVisibilityOptions
  )
  // Desktop rate-limit polls cannot describe remote-owned account auth.
  const accountAuthWarning = isRemoteAccountScope
    ? null
    : getCodexAccountAuthWarning({
        limits: codexRateLimits,
        target: codexRateLimitTarget,
        runtime: accountRuntime,
        activeAccountId: activeCodexAccountId,
        accountId: account.id
      })
  const needsReauthentication = Boolean(accountAuthWarning)
  const accountRuntimeView = getProviderAccountRuntime(account)
  const pauseControl = accountRuntimeView.runtime === 'host' ? model.pausedAccounts : undefined
  const isPaused = pauseControl?.isPaused('codex', account.id) === true
  const accountDetail = getCodexAccountDisplayDetail(account, codexAccounts.accounts)
  const plan = getObservedCodexAccountPlan(codexAccountUsage, account, accountRuntimeView)
  const isReauthing = codexAction === `reauth:${account.id}`
  const isRemoving = codexAction === `remove:${account.id}`
  const isBusy = codexAction !== 'idle' || accountRuntimeUnavailable

  return (
    <div
      key={account.id}
      className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left transition-colors ${
        needsReauthentication
          ? 'border-destructive/50 bg-destructive/5'
          : isActive
            ? 'border-foreground/20 bg-accent/15'
            : 'border-border/70 hover:border-border hover:bg-accent/8'
      }`}
    >
      <div className="flex w-full items-center justify-between gap-3 max-md:flex-col max-md:items-start">
        <button
          type="button"
          onClick={() => {
            const accountRuntimeView = getProviderAccountRuntime(account)
            void runCodexAccountAction(
              `select:${account.id}`,
              () =>
                selectCodexProviderAccount(accountOwner, {
                  accountId: account.id,
                  ...accountRuntimeView
                }),
              accountRuntimeView
            )
          }}
          disabled={isBusy}
          className="flex min-w-0 flex-1 flex-col gap-0.5 text-left disabled:cursor-default"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 break-words text-sm font-medium">
              {account.displayName ?? account.email}
            </span>
            <Badge
              variant="outline"
              className="h-4 shrink-0 rounded px-1.5 text-[10px] font-medium leading-none text-foreground/70"
            >
              {getCodexAccountRuntimeLabel(account, accountRuntime.label)}
            </Badge>
            {isActive ? (
              <Badge
                variant="outline"
                className="h-4 shrink-0 rounded px-1.5 text-[10px] font-medium leading-none text-foreground/80"
              >
                {t('accounts.names.launchDefault', 'Default for new sessions')}
              </Badge>
            ) : null}
            {needsReauthentication ? (
              <Badge
                variant="destructive"
                className="h-4 shrink-0 rounded px-1.5 text-[10px] font-medium leading-none"
              >
                {t('auto.components.settings.AccountsPane.589eba1eee', 'Needs re-auth')}
              </Badge>
            ) : null}
          </div>
          <div
            className={`flex min-w-0 items-center gap-1.5 text-[11px] max-sm:flex-wrap ${
              needsReauthentication ? 'text-destructive' : 'text-muted-foreground'
            }`}
          >
            {account.displayName ? <span className="break-words">{account.email}</span> : null}
            {accountDetail ? (
              <>
                <span className="min-w-0 break-words">{accountDetail}</span>
                <span className="shrink-0 opacity-50">•</span>
              </>
            ) : null}
            {needsReauthentication ? (
              <span className="truncate">
                {t(
                  'auto.components.settings.AccountsPane.3d245ef7d9',
                  'Codex reported this sign-in is out of date'
                )}
              </span>
            ) : null}
            {needsReauthentication ? <span className="shrink-0 opacity-50">•</span> : null}
            <span className="shrink-0">
              {formatAccountTimestamp(account.lastAuthenticatedAt, intlLocale)}
            </span>
          </div>
        </button>

        <div className="flex shrink-0 items-center justify-end gap-1 max-md:w-full max-md:flex-wrap">
          <SavedAccountRenameButton
            owner={accountOwner}
            provider="codex"
            account={account}
            identity={[accountDetail, account.email].filter(Boolean).join(' · ')}
          />
          {/* Keep maintenance actions lighter so account selection remains primary in dense lists. */}
          {pauseControl ? (
            <AccountPauseButton
              paused={isPaused}
              disabled={isRemoving}
              onToggle={() => pauseControl.toggle('codex', account.id)}
              t={t}
            />
          ) : null}
          <AccountRenameButton
            t={t}
            disabled={isRemoving}
            pending={model.renamingAccountKeys.has(`codex:${account.id}`)}
            onRename={() =>
              setRenameTarget(renameTargetFor('codex', account, getProviderAccountRuntime(account)))
            }
          />
          <AccountRowActionButton
            icon={<RefreshCw className="size-3.5" />}
            label={t('auto.components.settings.AccountsPane.8a0f870153', 'Re-authenticate')}
            onClick={(event) => {
              event.stopPropagation()
              void runCodexAccountAction(
                `reauth:${account.id}`,
                () =>
                  accountOwner.kind === 'environment'
                    ? signInCodexAccountOnHost(accountOwner, account.id)
                    : window.api.codexAccounts.reauthenticate({
                        accountId: account.id
                      }),
                getProviderAccountRuntime(account)
              )
            }}
            disabled={isBusy}
            pending={isReauthing}
          />
          <AccountRowActionButton
            icon={<Trash2 className="size-3.5" />}
            label={t('auto.components.settings.AccountsPane.db209ee572', 'Remove')}
            onClick={(event) => {
              event.stopPropagation()
              setRemoveCodexTarget({
                id: account.id,
                runtime: getProviderAccountRuntime(account)
              })
            }}
            disabled={isBusy}
            pending={isRemoving}
            destructive
          />
        </>
      }
    />
  )
}
