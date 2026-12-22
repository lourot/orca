import type { SettingsKeyTier } from './settings-key-policy-types'

export type SettingsCliKeyInfo = {
  tier: Exclude<SettingsKeyTier, 'internal'>
  /** Writable keys only: false when the running app picks the value up at its next start. */
  appliesLive?: boolean
  /** Writable keys only: `<key>.<entry>` edits one entry. */
  record?: boolean
}

/** What `settings.read` returns. Secret keys come back as `{ configured }`; internal keys never. */
export type SettingsReadResult = {
  values: Record<string, unknown>
  redacted: string[]
  policy: Record<string, SettingsCliKeyInfo>
}

export type SettingsSetKeyResult =
  | {
      status: 'applied' | 'unchanged'
      key: string
      path?: string
      /** The stored value after the write (the entry, with `path`). */
      value: unknown
      appliesLive: boolean
    }
  | { status: 'denied' | 'unavailable' | 'timed-out' | 'busy'; key: string; path?: string }
