import { createHash, randomUUID } from 'node:crypto'
import {
  AGENT_CREDENTIAL_MAX_DESCRIPTION_LENGTH,
  AGENT_CREDENTIAL_MAX_NAME_LENGTH,
  AGENT_CREDENTIAL_MAX_PROFILES,
  AGENT_CREDENTIAL_MAX_VALUE_BYTES,
  normalizeAgentCredentialVariables,
  type AgentCredentialProfileView,
  type AgentCredentialVariable,
  type AgentCredentialsSnapshot,
  type AgentCredentialsStatus
} from '../../shared/agent-credentials-types'
import {
  bindingsPayload,
  bindingsVerified,
  deleteSecretsFile,
  hashPayload,
  newSecretsData,
  protectedStorageAvailable,
  readBindingsState,
  readSecretsState,
  writeBindings,
  writeSecrets,
  type BindingsData,
  type SecretsData
} from './agent-credential-files'

export type AgentCredentialSelection =
  | { kind: 'closed' }
  | {
      kind: 'profile'
      profileId: string
      stamp: string
      /** The signed variable list the values were selected against. */
      variables: AgentCredentialVariable[]
      values: Record<string, string>
    }

// Why: a name stays stripped until restart even if the file later loses it (corruption, tampering).
const everManagedNames = new Set<string>()

function status(): AgentCredentialsStatus {
  const secrets = readSecretsState()
  if (secrets.kind === 'unavailable' || !protectedStorageAvailable()) {
    return 'unavailable'
  }
  if (secrets.kind === 'unreadable') {
    return 'unreadable'
  }
  return bindingsVerified(readBindingsState(), secrets) ? 'ready' : 'needs-approval'
}

export function getAgentCredentialsSnapshot(): AgentCredentialsSnapshot {
  const state = readBindingsState()
  const { data } = state
  const secrets = readSecretsState()
  const stored = secrets.kind === 'ok' ? secrets.data.profiles : {}
  const profiles: AgentCredentialProfileView[] = data.profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
    description: profile.description,
    valuesSet: Object.keys(stored[profile.id]?.values ?? {}).sort()
  }))
  const currentStatus = status()
  return {
    status: currentStatus,
    variables: data.variables,
    profiles,
    bindings: { ...data.bindings },
    review:
      currentStatus === 'needs-approval'
        ? { payloadHash: hashPayload(state.payload), unparseable: state.payload === null }
        : null
  }
}

/** Every name launches must strip, readable even when the bindings are unsigned or unreadable. */
export function readManagedAgentCredentialNames(): string[] {
  for (const entry of readBindingsState().data.variables) {
    everManagedNames.add(entry.variable)
  }
  return [...everManagedNames]
}

/** Any configured variable for an agent whose clients share one background server. */
export function hasSharedServiceAgentCredentialVariable(): boolean {
  return readBindingsState().data.variables.some((entry) => entry.sharedService)
}

let writeQueue: Promise<void> = Promise.resolve()

/** One write at a time: each read-modify-write must start from the file the previous one published. */
function enqueueWrite(write: () => Promise<void>): Promise<void> {
  const next = writeQueue.then(write)
  writeQueue = next.catch(() => {})
  return next
}

/** Writes start from verified state, so an edit can never silently approve unsigned bindings. */
function mutate(change: (bindings: BindingsData, secrets: SecretsData) => void): Promise<void> {
  return enqueueWrite(() => mutateNow(change))
}

async function mutateNow(
  change: (bindings: BindingsData, secrets: SecretsData) => void
): Promise<void> {
  if (!protectedStorageAvailable()) {
    throw new Error('Protected secret storage is unavailable on this machine.')
  }
  const secretsState = readSecretsState()
  if (secretsState.kind === 'unreadable' || secretsState.kind === 'unavailable') {
    throw new Error('Stored agent credentials cannot be read on this machine. Reset them first.')
  }
  const bindingsState = readBindingsState()
  if (!bindingsVerified(bindingsState, secretsState)) {
    throw new Error('Approve the restored agent credential bindings first.')
  }
  const secrets: SecretsData =
    secretsState.kind === 'ok' ? structuredClone(secretsState.data) : newSecretsData()
  const bindings = structuredClone(bindingsState.data)
  change(bindings, secrets)
  await signAndWrite(bindings, secrets)
}

async function signAndWrite(bindings: BindingsData, secrets: SecretsData): Promise<void> {
  await writeSecrets({ ...secrets, bindingsHash: hashPayload(bindingsPayload(bindings)) })
  await writeBindings(bindings, secrets.hmacKey)
}

function requireText(value: unknown, max: number, label: string, allowEmpty: boolean): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} is required.`)
  }
  const trimmed = value.trim()
  if (
    (!allowEmpty && !trimmed) ||
    trimmed.length > max ||
    [...trimmed].some((ch) => ch.charCodeAt(0) < 0x20)
  ) {
    throw new Error(`${label} is invalid.`)
  }
  return trimmed
}

export async function setAgentCredentialVariables(value: unknown): Promise<void> {
  await mutate((bindings, secrets) => {
    bindings.variables = normalizeAgentCredentialVariables(value)
    const names = new Set(bindings.variables.map((entry) => entry.variable))
    for (const profile of Object.values(secrets.profiles)) {
      for (const name of Object.keys(profile.values)) {
        if (!names.has(name)) {
          delete profile.values[name]
          profile.generation += 1
        }
      }
    }
  })
}

export async function saveAgentCredentialProfile(input: {
  id?: unknown
  name: unknown
  description: unknown
}): Promise<string> {
  const name = requireText(input.name, AGENT_CREDENTIAL_MAX_NAME_LENGTH, 'Profile name', false)
  const description = requireText(
    input.description ?? '',
    AGENT_CREDENTIAL_MAX_DESCRIPTION_LENGTH,
    'Description',
    true
  )
  let id = typeof input.id === 'string' ? input.id : ''
  await mutate((bindings, secrets) => {
    const existing = bindings.profiles.find((profile) => profile.id === id)
    if (existing) {
      existing.name = name
      existing.description = description
      return
    }
    if (id || bindings.profiles.length >= AGENT_CREDENTIAL_MAX_PROFILES) {
      throw new Error('Profile not found.')
    }
    id = randomUUID()
    bindings.profiles.push({ id, name, description })
    secrets.profiles[id] = { generation: 1, values: {} }
  })
  return id
}

export async function removeAgentCredentialProfile(profileId: unknown): Promise<void> {
  await mutate((bindings, secrets) => {
    bindings.profiles = bindings.profiles.filter((profile) => profile.id !== profileId)
    for (const [repoId, bound] of Object.entries(bindings.bindings)) {
      if (bound === profileId) {
        delete bindings.bindings[repoId]
      }
    }
    if (typeof profileId === 'string') {
      delete secrets.profiles[profileId]
    }
  })
}

export async function setAgentCredentialValue(
  profileId: unknown,
  variable: unknown,
  value: unknown
): Promise<void> {
  if (
    typeof profileId !== 'string' ||
    typeof variable !== 'string' ||
    (value !== null &&
      (typeof value !== 'string' ||
        !value ||
        value.includes('\0') ||
        Buffer.byteLength(value, 'utf8') > AGENT_CREDENTIAL_MAX_VALUE_BYTES))
  ) {
    throw new Error('Credential value is invalid.')
  }
  await mutate((bindings, secrets) => {
    if (!bindings.profiles.some((profile) => profile.id === profileId)) {
      throw new Error('Profile not found.')
    }
    if (!bindings.variables.some((entry) => entry.variable === variable)) {
      throw new Error('Variable is not managed.')
    }
    const profile = (secrets.profiles[profileId] ??= { generation: 0, values: {} })
    if (value === null) {
      delete profile.values[variable]
    } else {
      profile.values[variable] = value
    }
    profile.generation += 1
  })
}

export async function setRepoAgentCredentialBinding(
  repoId: string,
  profileId: unknown
): Promise<void> {
  if (!repoId || repoId === '__proto__' || repoId.length > 512) {
    throw new Error('Repository is invalid.')
  }
  if (profileId !== null && typeof profileId !== 'string') {
    throw new Error('Profile not found.')
  }
  await mutate((bindings) => {
    if (profileId === null) {
      delete bindings.bindings[repoId]
      return
    }
    if (!bindings.profiles.some((profile) => profile.id === profileId)) {
      throw new Error('Profile not found.')
    }
    bindings.bindings[repoId] = profileId
  })
}

/**
 * The owner reviewed restored or unsigned bindings: sign them with this machine's key. Signs only
 * the file the owner saw (`payloadHash` from the snapshot), never one changed since.
 */
export function approveAgentCredentialBindings(payloadHash: unknown): Promise<void> {
  return enqueueWrite(() => approveNow(payloadHash))
}

async function approveNow(payloadHash: unknown): Promise<void> {
  if (!protectedStorageAvailable()) {
    throw new Error('Protected secret storage is unavailable on this machine.')
  }
  const secretsState = readSecretsState()
  if (secretsState.kind === 'unreadable' || secretsState.kind === 'unavailable') {
    throw new Error('Stored agent credentials cannot be read on this machine. Reset them first.')
  }
  const bindings = readBindingsState()
  if (typeof payloadHash !== 'string' || payloadHash !== hashPayload(bindings.payload)) {
    throw new Error('The bindings changed since you reviewed them. Review them again.')
  }
  await signAndWrite(
    structuredClone(bindings.data),
    secretsState.kind === 'ok' ? structuredClone(secretsState.data) : newSecretsData()
  )
}

/** Drop an encrypted file this machine cannot read; its values must be entered again. */
export function resetAgentCredentialSecrets(): Promise<void> {
  return enqueueWrite(async () => {
    if (readSecretsState().kind !== 'unreadable') {
      throw new Error('Stored agent credentials are readable; nothing to reset.')
    }
    deleteSecretsFile()
  })
}

function variablesDigest(variables: AgentCredentialVariable[]): string {
  return createHash('sha256').update(JSON.stringify(variables)).digest('hex').slice(0, 12)
}

/** Closed unless both files are readable, the bindings carry this machine's signature, and the repo is bound. */
export function selectAgentCredentials(repoId: string): AgentCredentialSelection {
  if (!protectedStorageAvailable()) {
    return { kind: 'closed' }
  }
  const secrets = readSecretsState()
  const bindings = readBindingsState()
  if (secrets.kind !== 'ok' || !bindingsVerified(bindings, secrets)) {
    return { kind: 'closed' }
  }
  const profileId = Object.hasOwn(bindings.data.bindings, repoId)
    ? bindings.data.bindings[repoId]
    : undefined
  const stored = profileId ? secrets.data.profiles[profileId] : undefined
  if (!profileId || !stored || !bindings.data.profiles.some((p) => p.id === profileId)) {
    return { kind: 'closed' }
  }
  const values: Record<string, string> = {}
  for (const { variable } of bindings.data.variables) {
    if (Object.hasOwn(stored.values, variable)) {
      values[variable] = stored.values[variable]
    }
  }
  return {
    kind: 'profile',
    profileId,
    stamp: `${profileId}:${stored.generation}:${variablesDigest(bindings.data.variables)}`,
    variables: bindings.data.variables,
    values
  }
}
