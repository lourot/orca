export type ManagedAccountNameProvider = 'claude' | 'codex'

export type ManagedAccountDisplayNames = Partial<
  Record<ManagedAccountNameProvider, Record<string, string>>
>

export type ManagedAccountNameSettings = {
  /** Presentation only; changing names must not reroute a provider account. */
  managedAccountDisplayNames?: ManagedAccountDisplayNames
}

export const MANAGED_ACCOUNT_DISPLAY_NAME_MAX_LENGTH = 120

/** An older local snapshot can still contain a name that has since been reset. */
export function applyLocalAccountNames<
  State extends { accounts: { id: string; displayName?: string }[] }
>(
  state: State,
  settings: { managedAccountDisplayNames?: ManagedAccountDisplayNames },
  provider: ManagedAccountNameProvider,
  remote: boolean
): State {
  if (remote || !settings.managedAccountDisplayNames) {
    return state
  }
  return {
    ...state,
    accounts: state.accounts.map((account) => ({
      ...account,
      displayName: getManagedAccountDisplayName(
        settings.managedAccountDisplayNames,
        provider,
        account.id
      )
    }))
  }
}

/** Blank restores the provider's label. Validate at the owning process as well as in the form. */
export function normalizeManagedAccountDisplayName(input: unknown): string | null {
  if (typeof input !== 'string') {
    throw new Error('Account name must be text.')
  }
  const name = input.trim()
  if (
    name.length > MANAGED_ACCOUNT_DISPLAY_NAME_MAX_LENGTH ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(name)
  ) {
    throw new Error('Use up to 120 characters on a single line for the account name.')
  }
  return name || null
}

export function getManagedAccountDisplayName(
  names: ManagedAccountDisplayNames | undefined,
  provider: ManagedAccountNameProvider,
  id: string
): string | undefined {
  const entries = names?.[provider]
  const name = entries && Object.hasOwn(entries, id) ? entries[id] : undefined
  return typeof name === 'string' && name.trim() ? name : undefined
}

/** Write just one account's name without replacing other providers or account records. */
export function withManagedAccountDisplayName(
  names: ManagedAccountDisplayNames | undefined,
  provider: ManagedAccountNameProvider,
  id: string,
  name: string | null
): ManagedAccountDisplayNames | undefined {
  if ((getManagedAccountDisplayName(names, provider, id) ?? null) === name) {
    return names
  }
  const entries = { ...names?.[provider] }
  if (name === null) {
    delete entries[id]
    return { ...names, [provider]: entries }
  }
  return { ...names, [provider]: { ...entries, [id]: name } }
}
