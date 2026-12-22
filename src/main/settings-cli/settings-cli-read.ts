import { InvalidArgumentError } from '../runtime/rpc/core'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import {
  SETTINGS_KEY_POLICY,
  settingsKeyPolicy
} from '../../shared/settings-cli/settings-key-policy'
import type { SettingsKeyPolicy } from '../../shared/settings-cli/settings-key-policy-types'
import type {
  SettingsCliKeyInfo,
  SettingsReadResult
} from '../../shared/settings-cli/settings-cli-types'

type CliVisibleSettingsKeyPolicy = Exclude<SettingsKeyPolicy, { tier: 'internal' }>

/** Throws for a name that is not a settings key, or one the CLI never sees. */
export function requireCliVisibleSettingsKey(key: string): CliVisibleSettingsKeyPolicy {
  const policy = settingsKeyPolicy(key)
  if (!policy) {
    throw new InvalidArgumentError(
      `Unknown setting ${key}. Run \`orca settings list\` to see the keys.`
    )
  }
  if (policy.tier === 'internal') {
    throw new InvalidArgumentError(`${key} is internal to Orca and not exposed to the CLI.`)
  }
  return policy
}

function keyInfo(policy: CliVisibleSettingsKeyPolicy): SettingsCliKeyInfo {
  return 'schema' in policy
    ? { tier: policy.tier, appliesLive: policy.appliesLive, record: policy.record }
    : { tier: policy.tier }
}

function isConfigured(value: unknown): boolean {
  return value !== undefined && value !== null && value !== ''
}

/** Projects `settings` for the CLI: internal keys left out, secret values reduced to `{ configured }`. */
export function readSettingsForCli(
  settings: GlobalSettings,
  keys: readonly string[] | undefined
): SettingsReadResult {
  const requested = keys ?? Object.keys(SETTINGS_KEY_POLICY)
  const values: Record<string, unknown> = {}
  const redacted: string[] = []
  const policy: Record<string, SettingsCliKeyInfo> = {}
  const stored: Readonly<Record<string, unknown>> = settings
  for (const key of requested) {
    const keyPolicy = keys ? requireCliVisibleSettingsKey(key) : settingsKeyPolicy(key)
    if (!keyPolicy || keyPolicy.tier === 'internal') {
      continue
    }
    policy[key] = keyInfo(keyPolicy)
    const value = stored[key]
    if (keyPolicy.tier === 'secret') {
      values[key] = { configured: isConfigured(value) }
      redacted.push(key)
    } else {
      // JSON has no undefined; an unset optional key reads as null.
      values[key] = value ?? null
    }
  }
  return { values, redacted, policy }
}
