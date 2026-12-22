import type * as z from 'zod'
import type { GlobalSettings } from '../settings/global-settings-types'

/**
 * What the `orca` CLI may do with a settings key:
 * - `secret`: read as `{ configured }` only, never written.
 * - `internal`: migration markers and main-owned ledgers; not read or written.
 * - `read`: read only; change it in Orca Settings.
 * - `write`: read and written at once.
 * - `owner`: read; a write needs the owner's approval in the Orca window.
 */
export type SettingsKeyTier = 'secret' | 'internal' | 'read' | 'write' | 'owner'

export const SETTINGS_KEY_TIERS: readonly SettingsKeyTier[] = [
  'secret',
  'internal',
  'read',
  'write',
  'owner'
]

export type WritableSettingsKeyPolicy<TSchema extends z.ZodType = z.ZodType> = {
  tier: 'write' | 'owner'
  schema: TSchema
  /** False when the running app only picks the value up at its next start. */
  appliesLive: boolean
  /** A record keyed by name: `orca settings set <key>.<entry>` edits one entry. */
  record: boolean
}

type ReadOnlySettingsKeyPolicy = { tier: 'secret' } | { tier: 'internal' } | { tier: 'read' }

export type SettingsKeyPolicy = ReadOnlySettingsKeyPolicy | WritableSettingsKeyPolicy

/** A writable key's schema must produce the key's stored type, so a type change fails `tsc` here. */
export type SettingsKeyPolicyFor<K extends keyof GlobalSettings> =
  | ReadOnlySettingsKeyPolicy
  | WritableSettingsKeyPolicy<z.ZodType<GlobalSettings[K] | undefined>>

/** Every area table is a partial classification; the combined table must cover every key. */
export type SettingsKeyPolicyArea = { [K in keyof GlobalSettings]?: SettingsKeyPolicyFor<K> }

export const SECRET = { tier: 'secret' } as const
export const INTERNAL = { tier: 'internal' } as const
export const READ = { tier: 'read' } as const

type WritableOptions = { appliesLive?: boolean; record?: boolean }

export function write<TSchema extends z.ZodType>(
  schema: TSchema,
  options: WritableOptions = {}
): WritableSettingsKeyPolicy<TSchema> {
  return {
    tier: 'write',
    schema,
    appliesLive: options.appliesLive ?? true,
    record: options.record ?? false
  }
}

export function owner<TSchema extends z.ZodType>(
  schema: TSchema,
  options: WritableOptions = {}
): WritableSettingsKeyPolicy<TSchema> {
  return {
    tier: 'owner',
    schema,
    appliesLive: options.appliesLive ?? true,
    record: options.record ?? false
  }
}
