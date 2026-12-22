import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { getSecretStore, hasSecretStore } from '../../shared/secure-storage/secret-store'
import {
  normalizeAgentCredentialVariables,
  type AgentCredentialVariable
} from '../../shared/agent-credentials-types'
import { writeCredentialFileAtomic } from '../credentials/integration-credential-file'

const SECRETS_FILE = 'agent-credentials.v1.bin'
const BINDINGS_FILE = 'agent-credential-bindings.json'
const MAX_FILE_BYTES = 1024 * 1024

export type SecretProfile = { generation: number; values: Record<string, string> }
export type SecretsData = {
  version: 1
  hmacKey: string
  /** SHA-256 of the bindings payload last written: a replayed older signed file no longer matches. */
  bindingsHash: string | null
  profiles: Record<string, SecretProfile>
}
export type ProfileMeta = { id: string; name: string; description: string }
export type BindingsData = {
  variables: AgentCredentialVariable[]
  profiles: ProfileMeta[]
  bindings: Record<string, string>
}
export type SecretsState =
  | { kind: 'missing' }
  | { kind: 'unavailable' }
  | { kind: 'unreadable' }
  | { kind: 'ok'; data: SecretsData }
export type BindingsState = {
  data: BindingsData
  signed: boolean
  payload: string | null
  mac: string | null
}

function paths(): { secrets: string; bindings: string } | null {
  if (!hasAppEnvironment()) {
    return null
  }
  const root = getAppEnvironment().getPath('userData')
  return { secrets: join(root, SECRETS_FILE), bindings: join(root, BINDINGS_FILE) }
}

/** Weak backends (Linux basic_text) count as unavailable: this store never falls back to plaintext. */
export function protectedStorageAvailable(): boolean {
  if (!hasSecretStore()) {
    return false
  }
  const store = getSecretStore()
  return store.isEncryptionAvailable() && store.describeProtectionGap() === null
}

function statKey(path: string): string {
  try {
    const stat = lstatSync(path)
    return `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.isFile()}`
  } catch {
    return 'missing'
  }
}

function readBounded(path: string): Buffer | null {
  try {
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) {
      throw new Error('unsafe agent credential file')
    }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null
    }
    throw error
  }
  return readFileSync(path)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringMap(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string')
}

function parseSecrets(text: string): SecretsData {
  const value: unknown = JSON.parse(text)
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    typeof value.hmacKey !== 'string' ||
    value.hmacKey.length < 32 ||
    !isRecord(value.profiles)
  ) {
    throw new Error('invalid agent credential secrets')
  }
  const profiles: Record<string, SecretProfile> = {}
  for (const [id, profile] of Object.entries(value.profiles)) {
    if (
      !isRecord(profile) ||
      typeof profile.generation !== 'number' ||
      !Number.isSafeInteger(profile.generation) ||
      !isStringMap(profile.values)
    ) {
      throw new Error('invalid agent credential secrets')
    }
    profiles[id] = { generation: profile.generation, values: profile.values }
  }
  const bindingsHash = typeof value.bindingsHash === 'string' ? value.bindingsHash : null
  return { version: 1, hmacKey: value.hmacKey, bindingsHash, profiles }
}

function parseBindingsPayload(payload: string): BindingsData {
  const value: unknown = JSON.parse(payload)
  if (!isRecord(value) || !Array.isArray(value.profiles) || !isStringMap(value.bindings)) {
    throw new Error('invalid agent credential bindings')
  }
  const profiles = value.profiles.filter(
    (profile): profile is ProfileMeta =>
      isRecord(profile) &&
      typeof profile.id === 'string' &&
      typeof profile.name === 'string' &&
      typeof profile.description === 'string'
  )
  return {
    variables: normalizeAgentCredentialVariables(value.variables),
    profiles,
    bindings: value.bindings
  }
}

let secretsCache: { key: string; state: SecretsState } | null = null
let bindingsCache: { key: string; state: BindingsState } | null = null

export function readSecretsState(): SecretsState {
  const path = paths()?.secrets
  if (!path) {
    return { kind: 'unavailable' }
  }
  const key = statKey(path)
  if (secretsCache?.key === key) {
    return secretsCache.state
  }
  let state: SecretsState
  if (key === 'missing') {
    state = { kind: 'missing' }
  } else if (!protectedStorageAvailable()) {
    state = { kind: 'unavailable' }
  } else {
    try {
      const raw = readBounded(path)
      state = raw
        ? { kind: 'ok', data: parseSecrets(getSecretStore().decryptString(raw)) }
        : { kind: 'missing' }
    } catch {
      // Never surface the cause: a decrypt error message may echo bytes of the blob.
      state = { kind: 'unreadable' }
    }
  }
  secretsCache = { key, state }
  return state
}

const EMPTY_BINDINGS: BindingsData = { variables: [], profiles: [], bindings: {} }

/** Parsed even when unsigned, so managed names keep being stripped; `signed` is checked separately. */
export function readBindingsState(): BindingsState {
  const path = paths()?.bindings
  if (!path) {
    return { data: EMPTY_BINDINGS, signed: false, payload: null, mac: null }
  }
  const key = statKey(path)
  if (bindingsCache?.key === key) {
    return bindingsCache.state
  }
  let state: BindingsState = { data: EMPTY_BINDINGS, signed: true, payload: null, mac: null }
  if (key !== 'missing') {
    try {
      const raw = readBounded(path)
      const file: unknown = raw ? JSON.parse(raw.toString('utf8')) : null
      if (!isRecord(file) || file.version !== 1 || typeof file.payload !== 'string') {
        throw new Error('invalid agent credential bindings file')
      }
      state = {
        data: parseBindingsPayload(file.payload),
        signed: false,
        payload: file.payload,
        mac: typeof file.mac === 'string' ? file.mac : null
      }
    } catch {
      state = { data: EMPTY_BINDINGS, signed: false, payload: null, mac: null }
    }
  }
  bindingsCache = { key, state }
  return state
}

function sign(payload: string, hmacKey: string): string {
  return createHmac('sha256', Buffer.from(hmacKey, 'base64')).update(payload).digest('hex')
}

export function hashPayload(payload: string | null): string {
  return createHash('sha256')
    .update(payload ?? '')
    .digest('hex')
}

export function bindingsPayload(data: BindingsData): string {
  return JSON.stringify(data)
}

/** True when the bindings file is absent, or is the one this machine last signed. */
export function bindingsVerified(bindings: BindingsState, secrets: SecretsState): boolean {
  if (bindings.payload === null) {
    return bindings.signed
  }
  if (
    secrets.kind !== 'ok' ||
    bindings.mac === null ||
    secrets.data.bindingsHash !== hashPayload(bindings.payload)
  ) {
    return false
  }
  const expected = Buffer.from(sign(bindings.payload, secrets.data.hmacKey), 'hex')
  const actual = Buffer.from(bindings.mac, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function requireProtection(): void {
  if (!protectedStorageAvailable()) {
    throw new Error('Protected secret storage is unavailable on this machine.')
  }
}

function requirePaths(): { secrets: string; bindings: string } {
  const resolved = paths()
  if (!resolved) {
    throw new Error('Agent credentials are unavailable in this process.')
  }
  return resolved
}

// Why awaited: upstream's credential writer is async, and a truthy pending Promise once hid every
// failed write and let the next read see the previous file.
async function writeFile(path: string, data: Buffer): Promise<void> {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  if (!(await writeCredentialFileAtomic(path, data, undefined, true))) {
    throw new Error('Agent credentials could not be saved.')
  }
}

export function newSecretsData(): SecretsData {
  return {
    version: 1,
    hmacKey: randomBytes(32).toString('base64'),
    bindingsHash: null,
    profiles: {}
  }
}

export async function writeSecrets(data: SecretsData): Promise<void> {
  requireProtection()
  await writeFile(requirePaths().secrets, getSecretStore().encryptString(JSON.stringify(data)))
  secretsCache = null
}

/** Write `secrets` first with `bindingsHash` set for this payload: a crash in between fails closed. */
export async function writeBindings(data: BindingsData, hmacKey: string): Promise<void> {
  requireProtection()
  const payload = bindingsPayload(data)
  const file = JSON.stringify({ version: 1, payload, mac: sign(payload, hmacKey) }, null, 2)
  await writeFile(requirePaths().bindings, Buffer.from(`${file}\n`, 'utf8'))
  bindingsCache = null
}

export function deleteSecretsFile(): void {
  rmSync(requirePaths().secrets, { force: true })
  secretsCache = null
}

export function resetAgentCredentialFileCachesForTests(): void {
  secretsCache = null
  bindingsCache = null
}
