import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { getRequiredStringFlag } from '../arguments/flags'
import type {
  AgentCredentialBindingRequestResult,
  AgentCredentialsShowResult
} from '../../shared/agent-credentials-types'

// Outlasts the host's five-minute approval window so its own timed-out answer arrives.
const BIND_TIMEOUT = { timeoutMs: 6 * 60_000 }

function formatShow(result: AgentCredentialsShowResult): string {
  const profileNames = new Map(result.profiles.map((profile) => [profile.id, profile.name]))
  const lines = [`Status: ${result.status}`]
  lines.push(
    result.variables.length === 0
      ? 'Variables: none'
      : `Variables: ${result.variables.map((entry) => `${entry.variable} (${entry.agent})`).join(', ')}`
  )
  lines.push(result.profiles.length === 0 ? 'Profiles: none' : 'Profiles:')
  for (const profile of result.profiles) {
    const set = profile.valuesSet.length > 0 ? profile.valuesSet.join(', ') : 'none'
    lines.push(`  ${profile.name} (${profile.id}); values set: ${set}`)
  }
  const bindings = Object.entries(result.bindings)
  lines.push(bindings.length === 0 ? 'Bindings: none' : 'Bindings:')
  for (const [repoId, profileId] of bindings) {
    const repo = result.boundRepos[repoId]
    const repoLabel = repo ? `${repo.displayName} (${repo.path})` : repoId
    lines.push(`  ${repoLabel} -> ${profileNames.get(profileId) ?? profileId}`)
  }
  return lines.join('\n')
}

function formatBind(result: AgentCredentialBindingRequestResult): string {
  switch (result.status) {
    case 'approved':
      return `Approved: binding is now ${result.binding.profileId ?? 'none'}.`
    case 'unchanged':
      return `Unchanged: binding is already ${result.binding.profileId ?? 'none'}.`
    case 'denied':
      return 'Denied: the owner did not approve the change.'
    case 'unavailable':
      return 'Unavailable: nobody can approve now (Orca window hidden, minimized or absent).'
    case 'timed-out':
      return 'Timed out: nobody answered in the Orca window.'
    case 'busy':
      return 'Busy: another request is waiting for the owner. Try again later.'
  }
}

export const AGENT_CREDENTIAL_HANDLERS: Record<string, CommandHandler> = {
  'agent-credentials show': async ({ client, json }) => {
    const result = await client.call<AgentCredentialsShowResult>('agentCredentials.show')
    printResult(result, json, formatShow)
  },
  'agent-credentials bind': async ({ flags, client, json }) => {
    const repo = getRequiredStringFlag(flags, 'repo')
    const profile = getRequiredStringFlag(flags, 'credential-profile')
    process.stderr.write('Waiting for approval in the Orca window…\n')
    const result = await client.call<AgentCredentialBindingRequestResult>(
      'agentCredentials.requestBinding',
      { repo, profile: profile === 'none' ? null : profile },
      BIND_TIMEOUT
    )
    printResult(result, json, formatBind)
    if (result.result.status !== 'approved' && result.result.status !== 'unchanged') {
      process.exitCode = 1
    }
  }
}
