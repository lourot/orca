import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import {
  getOptionalStringFlag,
  getRequiredStringFlag,
  getRequiredStringFlagAllowingEmpty
} from '../arguments/flags'
import { RuntimeClientError } from '../runtime/connection/types'
import type {
  SettingsReadResult,
  SettingsSetKeyResult
} from '../../shared/settings-cli/settings-cli-types'

const LISTABLE_TIERS = ['secret', 'read', 'write', 'owner'] as const
// Outlasts the host's five-minute owner-approval window so its own timed-out answer arrives.
const SET_KEY_TIMEOUT = { timeoutMs: 6 * 60_000 }
const LIST_VALUE_WIDTH = 80

/** `<key>.<entry>`: keys have no dots, record entries may. */
export function splitSettingName(name: string): { key: string; path?: string } {
  const dot = name.indexOf('.')
  return dot === -1 ? { key: name } : { key: name.slice(0, dot), path: name.slice(dot + 1) }
}

export function formatSettingValue(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
}

function entryOf(value: unknown, path: string | undefined): unknown {
  if (path === undefined) {
    return value
  }
  return value !== null && typeof value === 'object' && Object.hasOwn(value, path)
    ? new Map(Object.entries(value)).get(path)
    : null
}

/** JSON first, so `15`, `true` and `{"a":1}` keep their types; anything else is sent as text. */
export function parseSettingValue(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function formatSetKey(result: SettingsSetKeyResult): string {
  const name = result.path === undefined ? result.key : `${result.key}.${result.path}`
  switch (result.status) {
    case 'applied':
      return `${name} = ${formatSettingValue(result.value)}${result.appliesLive ? '' : ' (takes effect at next start)'}`
    case 'unchanged':
      return `Unchanged: ${name} is already ${formatSettingValue(result.value)}.`
    case 'denied':
      return 'Denied: the owner did not approve the change.'
    case 'unavailable':
      return 'Unavailable: nobody can approve here (Orca window hidden, minimized or absent, or a headless server). Change it in Settings on that host.'
    case 'timed-out':
      return 'Timed out: nobody answered in the Orca window.'
    case 'busy':
      return 'Busy: another request is waiting for the owner. Try again later.'
  }
}

async function setKey(
  { client, json }: Parameters<CommandHandler>[0],
  setting: string,
  change: { value: unknown } | { unset: true }
): Promise<void> {
  const { key, path } = splitSettingName(setting)
  const response = await client.call<SettingsSetKeyResult>(
    'settings.setKey',
    { key, ...(path !== undefined ? { path } : {}), ...change },
    SET_KEY_TIMEOUT
  )
  printResult(response, json, formatSetKey)
  if (response.result.status !== 'applied' && response.result.status !== 'unchanged') {
    process.exitCode = 1
  }
}

function formatList(result: SettingsReadResult): string {
  const keys = Object.keys(result.policy).sort()
  if (keys.length === 0) {
    return 'No settings.'
  }
  const width = Math.max(...keys.map((key) => key.length))
  return keys
    .map((key) => {
      const value = JSON.stringify(result.values[key]) ?? 'null'
      const shown =
        value.length > LIST_VALUE_WIDTH ? `${value.slice(0, LIST_VALUE_WIDTH - 1)}…` : value
      return `${key.padEnd(width)}  ${result.policy[key].tier.padEnd(6)}  ${shown}`
    })
    .join('\n')
}

export const SETTINGS_HANDLERS: Record<string, CommandHandler> = {
  'settings list': async ({ flags, client, json }) => {
    const tier = getOptionalStringFlag(flags, 'tier')
    if (tier !== undefined && !LISTABLE_TIERS.some((listable) => listable === tier)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--tier must be one of ${LISTABLE_TIERS.join(', ')}.`
      )
    }
    const response = await client.call<SettingsReadResult>('settings.read', {})
    if (tier !== undefined) {
      const { values, policy } = response.result
      const keys = Object.keys(policy).filter((key) => policy[key].tier === tier)
      response.result = {
        values: Object.fromEntries(keys.map((key) => [key, values[key]])),
        redacted: response.result.redacted.filter((key) => keys.includes(key)),
        policy: Object.fromEntries(keys.map((key) => [key, policy[key]]))
      }
    }
    printResult(response, json, formatList)
  },
  'settings get': async ({ flags, client, json }) => {
    const { key, path } = splitSettingName(getRequiredStringFlag(flags, 'setting'))
    const response = await client.call<SettingsReadResult>('settings.read', { keys: [key] })
    const result = {
      key,
      ...(path !== undefined ? { path } : {}),
      tier: response.result.policy[key]?.tier,
      value: entryOf(response.result.values[key], path)
    }
    printResult({ ...response, result }, json, (shown) => formatSettingValue(shown.value))
  },
  'settings set': async (context) => {
    const setting = getRequiredStringFlag(context.flags, 'setting')
    const text = getRequiredStringFlagAllowingEmpty(context.flags, 'setting-value')
    await setKey(context, setting, { value: parseSettingValue(text) })
  },
  'settings unset': async (context) => {
    await setKey(context, getRequiredStringFlag(context.flags, 'setting'), { unset: true })
  }
}
