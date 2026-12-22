import type { GlobalSettings } from '../settings/global-settings-types'
import { AGENT_SETTINGS_KEY_POLICY } from './settings-key-policy-agents'
import { APP_SETTINGS_KEY_POLICY } from './settings-key-policy-app'
import { TERMINAL_EDITOR_SETTINGS_KEY_POLICY } from './settings-key-policy-terminal-editor'
import type { SettingsKeyPolicy, SettingsKeyPolicyFor } from './settings-key-policy-types'

type AssertTrue<T extends true> = T
type Disjoint<A, B> = [keyof A & keyof B] extends [never] ? true : false

/** A key in two area tables would silently take the later tier. */
export type SettingsKeyPolicyAreasAreDisjoint = AssertTrue<
  Disjoint<typeof APP_SETTINGS_KEY_POLICY, typeof TERMINAL_EDITOR_SETTINGS_KEY_POLICY> &
    Disjoint<typeof APP_SETTINGS_KEY_POLICY, typeof AGENT_SETTINGS_KEY_POLICY> &
    Disjoint<typeof TERMINAL_EDITOR_SETTINGS_KEY_POLICY, typeof AGENT_SETTINGS_KEY_POLICY>
>

/**
 * The CLI tier of every `GlobalSettings` key. `tsc` fails here when a key (ours or from an
 * upstream merge) is unclassified, so a new key is never exposed by default.
 */
export const SETTINGS_KEY_POLICY = {
  ...APP_SETTINGS_KEY_POLICY,
  ...TERMINAL_EDITOR_SETTINGS_KEY_POLICY,
  ...AGENT_SETTINGS_KEY_POLICY
} satisfies { [K in keyof GlobalSettings]: SettingsKeyPolicyFor<K> }

/** The policy of a key typed by a caller, or undefined when it is not a settings key. */
export function settingsKeyPolicy(key: string): SettingsKeyPolicy | undefined {
  const policies: Readonly<Record<string, SettingsKeyPolicy>> = SETTINGS_KEY_POLICY
  return Object.hasOwn(policies, key) ? policies[key] : undefined
}
