import type {
  AgentCredentialVariable,
  AgentCredentialsSnapshot
} from '../../shared/agent-credentials-types'

/** Every call resolves to the current snapshot; credential values are write-only. */
export type AgentCredentialsApi = {
  get: () => Promise<AgentCredentialsSnapshot>
  setVariables: (variables: AgentCredentialVariable[]) => Promise<AgentCredentialsSnapshot>
  saveProfile: (input: {
    id?: string
    name: string
    description: string
  }) => Promise<AgentCredentialsSnapshot>
  removeProfile: (profileId: string) => Promise<AgentCredentialsSnapshot>
  setValue: (
    profileId: string,
    variable: string,
    value: string | null
  ) => Promise<AgentCredentialsSnapshot>
  setRepoBinding: (repoId: string, profileId: string | null) => Promise<AgentCredentialsSnapshot>
  /** Signs only the bindings whose `review.payloadHash` the owner saw. */
  approveBindings: (payloadHash: string) => Promise<AgentCredentialsSnapshot>
  resetSecrets: () => Promise<AgentCredentialsSnapshot>
}
