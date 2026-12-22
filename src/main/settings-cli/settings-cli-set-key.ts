import { homedir } from 'node:os'
import { isDeepStrictEqual } from 'node:util'
import * as z from 'zod'
import { InvalidArgumentError, type RpcContext } from '../runtime/rpc/core'
import { getDefaultSettings } from '../../shared/orca-profiles/constants'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { PAIRED_DESKTOP_ONLY_HOST_SETTING_KEYS } from '../../shared/settings/host-owned-settings'
import type { WritableSettingsKeyPolicy } from '../../shared/settings-cli/settings-key-policy-types'
import type { SettingsSetKeyResult } from '../../shared/settings-cli/settings-cli-types'
import { requireCliVisibleSettingsKey } from './settings-cli-read'
import { applyHostSettingsUpdate, readHostSettings } from './settings-cli-host'
import { requestSettingsOwnerApproval } from './settings-cli-owner-approval'

export type SettingsSetKeyRequest = {
  key: string
  path?: string
  value?: unknown
  unset?: true
}

function settingLabel({ key, path }: SettingsSetKeyRequest): string {
  return path === undefined ? key : `${key}.${path}`
}

function requireWritablePolicy(request: SettingsSetKeyRequest): WritableSettingsKeyPolicy {
  const { key } = request
  const policy = requireCliVisibleSettingsKey(key)
  // Upstream's paired-desktop-only keys stay out of every CLI write, whatever their tier here.
  if (PAIRED_DESKTOP_ONLY_HOST_SETTING_KEYS.some((desktopOnly) => desktopOnly === key)) {
    throw new InvalidArgumentError('Change this setting from the Orca desktop app.')
  }
  if (policy.tier === 'secret' || policy.tier === 'read') {
    throw new InvalidArgumentError(
      `${key} is ${policy.tier === 'secret' ? 'a secret' : 'read-only for the CLI'}; change it in Orca Settings.`
    )
  }
  if (request.path !== undefined && !policy.record) {
    throw new InvalidArgumentError(`${key} has no entries; set it without .${request.path}.`)
  }
  return policy
}

function entriesOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {}
}

/** The whole value the key will hold: a record keeps its other entries; unset restores the default. */
function nextValue(request: SettingsSetKeyRequest, current: unknown): unknown {
  const { key, path } = request
  if (path === undefined) {
    if (request.unset) {
      const defaults: Readonly<Record<string, unknown>> = getDefaultSettings(homedir())
      return defaults[key]
    }
    return request.value
  }
  const entries = entriesOf(current)
  if (request.unset) {
    delete entries[path]
  } else {
    entries[path] = request.value
  }
  return entries
}

function entryValue(value: unknown, path: string | undefined): unknown {
  return path === undefined ? value : (entriesOf(value)[path] ?? null)
}

function parseNextValue(
  request: SettingsSetKeyRequest,
  policy: WritableSettingsKeyPolicy,
  next: unknown
): unknown {
  // A key with no default (optional, never set) unsets to absent.
  if (next === undefined) {
    return undefined
  }
  const parsed = policy.schema.safeParse(next)
  if (!parsed.success) {
    throw new InvalidArgumentError(
      `Invalid value for ${settingLabel(request)}: ${z.prettifyError(parsed.error)}`
    )
  }
  return parsed.data
}

/** Who asked: only the local orca CLI may request an owner-tier change. */
export type SettingsSetKeyCaller = Pick<RpcContext, 'caller' | 'plugin' | 'signal'>

function assertOwnerRequestCaller(caller: SettingsSetKeyCaller, key: string): void {
  // Why local CLI only: a paired device or window has its person change it in Settings instead.
  if (caller.caller?.kind !== 'local-cli' || caller.plugin) {
    throw Object.assign(
      new Error(
        `Only the local orca CLI can request a change to ${key}; change it in Orca Settings.`
      ),
      { code: 'forbidden' }
    )
  }
}

/**
 * Validates and applies one CLI settings write through the window's own write path. An owner-tier
 * key applies only after the owner approves in the window; no caller can supply its own approval.
 */
export async function setSettingsKey(
  request: SettingsSetKeyRequest,
  caller: SettingsSetKeyCaller
): Promise<SettingsSetKeyResult> {
  const policy = requireWritablePolicy(request)
  const { key, path } = request
  if (policy.tier === 'owner') {
    assertOwnerRequestCaller(caller, key)
  }
  const stored: Readonly<Record<string, unknown>> = readHostSettings()
  const current = stored[key]
  const next = parseNextValue(request, policy, nextValue(request, current))
  const reply = { key, ...(path !== undefined ? { path } : {}), appliesLive: policy.appliesLive }
  if (isDeepStrictEqual(next, current)) {
    return { status: 'unchanged', ...reply, value: entryValue(current, path) ?? null }
  }
  if (policy.tier === 'owner') {
    const answer = await requestSettingsOwnerApproval({
      setting: settingLabel(request),
      from: path === undefined ? current : entriesOf(current)[path],
      to: path === undefined ? next : entriesOf(next)[path],
      signal: caller.signal
    })
    if (answer !== 'approved') {
      return { status: answer, key, ...(path !== undefined ? { path } : {}) }
    }
  }
  // The key's schema checked `next` against GlobalSettings[key].
  const update: Partial<GlobalSettings> = {}
  Object.assign(update, { [key]: next })
  await applyHostSettingsUpdate(update)
  const applied: Readonly<Record<string, unknown>> = readHostSettings()
  return { status: 'applied', ...reply, value: entryValue(applied[key], path) ?? null }
}
