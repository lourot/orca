/** One environment variable Orca manages for agent launches. Names only; values never leave main. */
export type AgentCredentialVariable = {
  variable: string
  /** TUI agent id the variable belongs to. */
  agent: string
  /** Derived from `agent`: its clients share one background server (OpenCode 2), so the value is
   *  set only on Orca's private-server launch of it. */
  sharedService: boolean
}

export type AgentCredentialProfileView = {
  id: string
  name: string
  description: string
  /** Variable names with a stored value. */
  valuesSet: string[]
}

export type AgentCredentialsStatus =
  /** Encrypted storage works and the bindings carry this machine's signature. */
  | 'ready'
  /** No protected secret storage on this host: every launch stays closed. */
  | 'unavailable'
  /** The encrypted file exists but cannot be read here (another machine's key). */
  | 'unreadable'
  /** Bindings were not signed on this machine (restore or tampering): launches stay closed until approved. */
  | 'needs-approval'

export type AgentCredentialsSnapshot = {
  status: AgentCredentialsStatus
  variables: AgentCredentialVariable[]
  profiles: AgentCredentialProfileView[]
  /** repoId -> profileId */
  bindings: Record<string, string>
  /** With `needs-approval`: what Approve all would sign. `unparseable` means it signs empty bindings. */
  review: { payloadHash: string; unparseable: boolean } | null
}

/** Agents whose clients share one background server that keeps the scope of whoever started it. */
export const SHARED_SERVICE_AGENTS: ReadonlySet<string> = new Set(['opencode', 'opencode2'])

export const AGENT_CREDENTIAL_VARIABLE_NAME = /^[A-Z_][A-Z0-9_]{0,127}$/
export const AGENT_CREDENTIAL_MAX_VARIABLES = 16
export const AGENT_CREDENTIAL_MAX_PROFILES = 64
export const AGENT_CREDENTIAL_MAX_NAME_LENGTH = 80
export const AGENT_CREDENTIAL_MAX_DESCRIPTION_LENGTH = 500
export const AGENT_CREDENTIAL_MAX_VALUE_BYTES = 8 * 1024

const RESERVED_VARIABLE_NAMES = new Set([
  'PATH',
  'HOME',
  'SHELL',
  'USER',
  'TERM',
  'LANG',
  'ZDOTDIR',
  'HISTFILE',
  'CODEX_HOME',
  'CLAUDE_CONFIG_DIR'
])
// Orca sets these itself (account homes, hooks, isolation); deleting them would break launches.
const RESERVED_VARIABLE_PREFIXES = ['ORCA_', 'XDG_', 'GIT_', 'OPENCODE_', 'LC_', 'DYLD_', 'LD_']

/** Names an agent-credential variable may not take: shell essentials and env Orca writes itself. */
export function isAllowedAgentCredentialVariableName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    AGENT_CREDENTIAL_VARIABLE_NAME.test(name) &&
    !RESERVED_VARIABLE_NAMES.has(name) &&
    !RESERVED_VARIABLE_PREFIXES.some((prefix) => name.startsWith(prefix))
  )
}

/** Keep valid, unique entries naming an agent; `sharedService` always follows the agent. */
export function normalizeAgentCredentialVariables(value: unknown): AgentCredentialVariable[] {
  if (!Array.isArray(value)) {
    return []
  }
  const seen = new Set<string>()
  const result: AgentCredentialVariable[] = []
  for (const entry of value) {
    if (result.length >= AGENT_CREDENTIAL_MAX_VARIABLES) {
      break
    }
    if (typeof entry !== 'object' || entry === null) {
      continue
    }
    const fields = new Map(Object.entries(entry))
    const variable = fields.get('variable')
    const agent = fields.get('agent')
    if (!isAllowedAgentCredentialVariableName(variable) || seen.has(variable)) {
      continue
    }
    if (typeof agent !== 'string' || !/^[a-z0-9-]{1,40}$/.test(agent)) {
      continue
    }
    seen.add(variable)
    result.push({ variable, agent, sharedService: SHARED_SERVICE_AGENTS.has(agent) })
  }
  return result
}

/** What `agentCredentials.show` returns: the snapshot without the approval hash Approve all signs. */
export type AgentCredentialsShowResult = Omit<AgentCredentialsSnapshot, 'review'> & {
  review: { unparseable: boolean } | null
  /** Display name and path of each bound repo this host knows. */
  boundRepos: Record<string, { displayName: string; path: string }>
}

export type AgentCredentialBindingRequestResult =
  | {
      status: 'approved' | 'unchanged'
      binding: { repoId: string; profileId: string | null }
    }
  | { status: 'denied' | 'unavailable' | 'timed-out' | 'busy' }
