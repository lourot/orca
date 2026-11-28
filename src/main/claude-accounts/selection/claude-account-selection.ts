import type {
  ClaudeManagedAccount,
  ClaudeManagedAccountSummary,
  ClaudeRateLimitAccountsState
} from '../../shared/managed-account-types'
import type { GlobalSettings } from '../../shared/global-settings-types'
import type { RateLimitService } from '../rate-limits/service/rate-limit-service'
import { claudeStateFile, readClaudeFolderLogin } from './claude-account-folder'
import { compareClaudeOrganization, isDifferentClaudeLogin } from './claude-saved-login'
import {
  getManagedAccountDisplayName,
  normalizeManagedAccountDisplayName,
  withManagedAccountDisplayName
} from '../../shared/managed-account-display-names'
import { savedWslClaudeAccountHome } from './claude-profile-wsl-paths'
import type { ClaudeRuntimeAuthService } from './runtime-auth-service'
import {
  getClaudeSelectionTargetForAccount,
  getClaudeWslSelectionKey,
  getSelectedClaudeAccountIdForTarget,
  normalizeClaudeAccountSelectionTarget,
  normalizeClaudeRuntimeSelection,
  pruneInvalidClaudeRuntimeSelection,
  removeClaudeAccountIdFromSelection,
  setSelectedClaudeAccountIdForTarget,
  type ClaudeAccountSelectionTarget
} from './runtime-selection'
import { hostSystemDefaultUsageId } from '../../../shared/agent-accounts/host-system-default-usage'
import {
  accountHoldsNoLogin,
  claudeSelectionApplier,
  type ClaudeSelectionOutcome
} from './claude-account-selection-sync'
import {
  observedClaudeManagedLogin,
  savedClaudeManagedAccountSummary
} from './observed-claude-managed-login'

export const CLAUDE_ACCOUNT_NEEDS_SIGN_IN_MESSAGE =
  'Sign in to this Claude account again before selecting it.'

export const CLAUDE_ACCOUNT_FOLDER_IN_USE_MESSAGE =
  "Orca couldn't delete this Claude account's folder. Quit any Claude running in this account, then remove it again."

export type ClaudeAccountSettings = Pick<
  GlobalSettings,
  | 'claudeManagedAccounts'
  | 'activeClaudeManagedAccountId'
  | 'activeClaudeManagedAccountIdsByRuntime'
  | 'managedAccountDisplayNames'
>

export type ClaudeAccountStore = {
  getSettings: () => ClaudeAccountSettings
  updateSettings: (
    patch: Partial<ClaudeAccountSettings>,
    options?: { notifyListeners?: boolean }
  ) => unknown
}

export type ClaudeAccountRuntime = Pick<
  ClaudeRuntimeAuthService,
  'syncForCurrentSelection' | 'publishAll' | 'removeAccountFolder' | 'prepareAccountFolder'
> & {
  router: Pick<
    ClaudeRuntimeAuthService['router'],
    | 'accountHome'
    | 'userConfigDir'
    | 'systemDefaultHome'
    | 'copiedLoginIntoSystemDefault'
    | 'coveredBySystemDefault'
  >
}

export type ClaudeAccountUsage = Pick<
  RateLimitService,
  'evictInactiveClaudeCache' | 'refreshForClaudeAccountChange'
>

export class ClaudeAccountSelection {
  constructor(
    private readonly store: ClaudeAccountStore,
    private readonly rateLimits: ClaudeAccountUsage,
    private readonly runtimeAuth: ClaudeAccountRuntime,
    /** A saved selection reached new launches (`moved`: running agents may need to follow it). */
    private readonly selectionApplied: (outcome: ClaudeSelectionOutcome) => void = () => {}
  ) {}

  /** Saves and publishes a selection, restoring the earlier one on failure. */
  private readonly applySelection = claudeSelectionApplier(
    () => this.runtimeAuth,
    (patch) => this.saveSettings(patch),
    (outcome) => this.selectionApplied(outcome)
  )

  list(): ClaudeRateLimitAccountsState {
    this.pruneSelection()
    const settings = this.store.getSettings()
    const selection = normalizeClaudeRuntimeSelection(settings)
    const accounts = settings.claudeManagedAccounts
      .map((account): ClaudeManagedAccountSummary => {
        try {
          return this.summarize(account)
        } catch (error) {
          console.warn('[claude-accounts] Could not read account folder:', error)
          return { ...this.savedSummary(account), needsSignIn: true }
        }
      })
      .sort((a, b) => b.updatedAt - a.updatedAt)
    const userConfigDir = this.runtimeAuth.router.userConfigDir()
    const systemDefault =
      accounts.length > 0 ? readClaudeFolderLogin(claudeStateFile(userConfigDir), 5_000) : null
    return {
      accounts,
      activeAccountId: selection.host,
      activeAccountIdsByRuntime: selection,
      ...(accounts.length > 0
        ? { systemDefaultHome: this.runtimeAuth.router.systemDefaultHome() }
        : {}),
      ...(systemDefault ? { systemDefaultEmail: systemDefault.email } : {}),
      ...(systemDefault?.organizationUuid
        ? { systemDefaultOrganizationUuid: systemDefault.organizationUuid }
        : {}),
      ...(systemDefault && this.runtimeAuth.router.copiedLoginIntoSystemDefault()
        ? { systemDefaultMayBeCopied: true }
        : {})
    }
  }

  private summarize(account: ClaudeManagedAccount): ClaudeManagedAccountSummary {
    let summary = this.savedSummary(account)
    if (account.managedAuthRuntime === 'wsl') {
      return savedWslClaudeAccountHome(account) ? summary : { ...summary, needsSignIn: true }
    }
    const home = this.runtimeAuth.router.accountHome(account.id)
    const login = readClaudeFolderLogin(claudeStateFile(home))
    if (login) {
      const organizationUnverified =
        Boolean(account.organizationUuid?.trim()) &&
        compareClaudeOrganization(account, login) === 'unknown'
      const addedAs =
        isDifferentClaudeLogin(account, login) || organizationUnverified
          ? { email: account.email, organizationName: account.organizationName }
          : undefined
      return {
        ...summary,
        home,
        email: login.email,
        organizationUuid: login.organizationUuid,
        organizationName: login.organizationName,
        ...(addedAs ? { addedAs } : {}),
        ...(organizationUnverified ? { organizationUnverified: true as const } : {})
      }
      return { ...summary, ...login, home }
    }
    return this.runtimeAuth.router.coveredBySystemDefault(account.id)
      ? { ...summary, home, runsOnSystemDefault: true }
      : { ...summary, home, needsSignIn: true }
  }

  private savedSummary(account: ClaudeManagedAccount): ClaudeManagedAccountSummary {
    const displayName = getManagedAccountDisplayName(
      this.store.getSettings().managedAccountDisplayNames,
      'claude',
      account.id
    )
    return {
      id: account.id,
      ...(displayName ? { displayName } : {}),
      email: account.email,
      managedAuthRuntime: account.managedAuthRuntime ?? 'host',
      wslDistro: account.wslDistro ?? null,
      authMethod: account.authMethod ?? 'unknown',
      organizationUuid: account.organizationUuid ?? null,
      organizationName: account.organizationName ?? null,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
      lastAuthenticatedAt: account.lastAuthenticatedAt
    }
  }

  rename(accountId: string, input: unknown): boolean {
    this.requireAccount(accountId)
    const current = this.store.getSettings().managedAccountDisplayNames
    const next = withManagedAccountDisplayName(
      current,
      'claude',
      accountId,
      normalizeManagedAccountDisplayName(input)
    )
    if (next !== current) {
      this.saveSettings({ managedAccountDisplayNames: next })
      return true
    }
    return false
  }

  async remove(accountId: string): Promise<ClaudeRateLimitAccountsState> {
    const account = this.requireAccount(accountId)
    const settings = this.store.getSettings()
    const target = getClaudeSelectionTargetForAccount(account)
    const wasSelected = getSelectedClaudeAccountIdForTarget(settings, target) === accountId
    const nextSelection = removeClaudeAccountIdFromSelection(
      normalizeClaudeRuntimeSelection(settings),
      accountId
    )
    await this.applySelection(settings, target, {
      activeClaudeManagedAccountId:
        settings.activeClaudeManagedAccountId === accountId ? null : nextSelection.host,
      activeClaudeManagedAccountIdsByRuntime: nextSelection
    })
    this.selectionApplied(wasSelected ? 'moved' : 'unchanged')
    try {
      await this.runtimeAuth.removeAccountFolder(accountId, target)
    } catch (error) {
      console.warn('[claude-accounts] Could not delete the account folder:', error)
      throw new Error(CLAUDE_ACCOUNT_FOLDER_IN_USE_MESSAGE)
    }
    const remaining = this.store.getSettings()
    this.saveSettings({
      claudeManagedAccounts: remaining.claudeManagedAccounts.filter(
        (entry) => entry.id !== accountId
      ),
      managedAccountDisplayNames: withManagedAccountDisplayName(
        remaining.managedAccountDisplayNames,
        'claude',
        accountId,
        null
      )
    })
    await this.runtimeAuth.syncForCurrentSelection(target)
    this.rateLimits.evictInactiveClaudeCache(accountId)
    this.refreshUsage(wasSelected ? accountId : undefined, target)
    return this.list()
  }

  /** Names only; the account's record, sign-in and selection stay untouched. */
  rename(accountId: string, displayName: string | null): ClaudeRateLimitAccountsState {
    this.requireAccount(accountId)
    const names = withManagedAccountDisplayName(
      this.store.getSettings().managedAccountDisplayNames,
      'claude',
      accountId,
      normalizeManagedAccountDisplayName(displayName)
    )
    if (names) {
      this.saveSettings({ managedAccountDisplayNames: names })
    }
    return this.list()
  }

  async select(
    accountId: string | null,
    target?: ClaudeAccountSelectionTarget,
    beforeCommit?: () => void
  ): Promise<ClaudeRateLimitAccountsState> {
    let effectiveTarget = target
    if (accountId !== null) {
      const account = this.requireAccount(accountId)
      const accountTarget = getClaudeSelectionTargetForAccount(account)
      const requested = normalizeClaudeAccountSelectionTarget(target ?? accountTarget)
      const owned = normalizeClaudeAccountSelectionTarget(accountTarget)
      if (
        requested.runtime !== owned.runtime ||
        (requested.wslDistro !== null &&
          getClaudeWslSelectionKey(requested.wslDistro) !==
            getClaudeWslSelectionKey(owned.wslDistro))
      ) {
        throw new Error('That Claude account belongs to a different runtime.')
      }
      const { needsSignIn, home, runsOnSystemDefault } = this.summarize(account)
      if (needsSignIn || (home && !runsOnSystemDefault && (await accountHoldsNoLogin(home)))) {
        throw new Error(CLAUDE_ACCOUNT_NEEDS_SIGN_IN_MESSAGE)
      }
      effectiveTarget = accountTarget
    }
    beforeCommit?.()
    const previous = this.store.getSettings()
    const outgoingAccountId = getSelectedClaudeAccountIdForTarget(previous, effectiveTarget)
    const nextSelection = setSelectedClaudeAccountIdForTarget(
      normalizeClaudeRuntimeSelection(previous),
      accountId,
      effectiveTarget
    )
    await this.applySelection(previous, effectiveTarget, {
      activeClaudeManagedAccountId:
        effectiveTarget?.runtime === 'wsl' ? nextSelection.host : accountId,
      activeClaudeManagedAccountIdsByRuntime: nextSelection
    })
    this.selectionApplied('moved')
    this.refreshUsage(
      outgoingAccountId ?? hostSystemDefaultUsageId('claude', effectiveTarget),
      effectiveTarget
    )
    return this.list()
  }

  /** Usage failures must not undo account changes. */
  refreshUsage(
    outgoingAccountId: string | null | undefined,
    target: ClaudeAccountSelectionTarget | undefined
  ): void {
    void this.rateLimits
      .refreshForClaudeAccountChange(outgoingAccountId ?? undefined, target)
      .catch((error: unknown) =>
        console.warn('[claude-accounts] Usage unavailable after account change:', error)
      )
  }

  findAccount(accountId: string): ClaudeManagedAccount | undefined {
    return this.store.getSettings().claudeManagedAccounts.find((entry) => entry.id === accountId)
  }

  requireAccount(accountId: string): ClaudeManagedAccount {
    const account = this.findAccount(accountId)
    if (!account) {
      throw new Error('That Claude account no longer exists.')
    }
    return account
  }

  saveSettings(patch: Partial<ClaudeAccountSettings>): void {
    this.store.updateSettings(patch, { notifyListeners: true })
  }

  private pruneSelection(): void {
    const settings = this.store.getSettings()
    const current = normalizeClaudeRuntimeSelection(settings)
    const next = pruneInvalidClaudeRuntimeSelection(current, settings.claudeManagedAccounts)
    if (
      next.host !== settings.activeClaudeManagedAccountId ||
      JSON.stringify(next) !== JSON.stringify(current)
    ) {
      this.store.updateSettings({
        activeClaudeManagedAccountId: next.host,
        activeClaudeManagedAccountIdsByRuntime: next
      })
    }
  }
}
