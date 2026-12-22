import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { Repo } from '../../../shared/repository/repo-types'
import type { AgentCredentialsSnapshot } from '../../../shared/agent-credentials-types'
import { isTrustedUIRenderer } from '../ui'
import { stripManagedAgentCredentials } from '../../agent-credentials/agent-credential-launch-env'
import {
  approveAgentCredentialBindings,
  getAgentCredentialsSnapshot,
  removeAgentCredentialProfile,
  resetAgentCredentialSecrets,
  saveAgentCredentialProfile,
  setAgentCredentialValue,
  setAgentCredentialVariables,
  setRepoAgentCredentialBinding
} from '../../agent-credentials/agent-credential-store'
import { assertAgentCredentialRepo } from '../../agent-credentials/agent-credential-repo-scope'

type RepoLookup = { getRepo: (id: string) => Repo | undefined }

/**
 * Editing is window-only on purpose: agents can call runtime RPC, CLI and mobile routes and would
 * choose their own credentials. The CLI may only list bindings and request a binding change, which
 * applies after the owner confirms it in this window. Never returns a credential value.
 */
export function registerAgentCredentialsHandlers(store: RepoLookup): void {
  // Helpers inherit process.env; a credential reaches a child only through its own launch.
  stripManagedAgentCredentials(process.env)
  const handle = (channel: string, run: (args: unknown[]) => unknown): void => {
    // macOS window recreation re-registers repository handlers.
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!isTrustedUIRenderer(event.sender)) {
        throw new Error('Untrusted sender.')
      }
      await run(args)
      return getAgentCredentialsSnapshot()
    })
  }

  ipcMain.removeHandler('agentCredentials:get')
  ipcMain.handle('agentCredentials:get', (event): AgentCredentialsSnapshot => {
    if (!isTrustedUIRenderer(event.sender)) {
      throw new Error('Untrusted sender.')
    }
    return getAgentCredentialsSnapshot()
  })
  handle('agentCredentials:setVariables', async ([variables]) => {
    await setAgentCredentialVariables(variables)
    stripManagedAgentCredentials(process.env)
  })
  handle('agentCredentials:saveProfile', async ([input]) => {
    const fields = new Map(typeof input === 'object' && input !== null ? Object.entries(input) : [])
    await saveAgentCredentialProfile({
      id: fields.get('id'),
      name: fields.get('name'),
      description: fields.get('description')
    })
  })
  handle('agentCredentials:removeProfile', ([profileId]) => removeAgentCredentialProfile(profileId))
  handle('agentCredentials:setValue', ([profileId, variable, value]) =>
    setAgentCredentialValue(profileId, variable, value)
  )
  handle('agentCredentials:setRepoBinding', async ([repoId, profileId]) => {
    const repo = typeof repoId === 'string' ? store.getRepo(repoId) : undefined
    assertAgentCredentialRepo(repo)
    await setRepoAgentCredentialBinding(repo.id, profileId)
  })
  handle('agentCredentials:approveBindings', ([payloadHash]) =>
    approveAgentCredentialBindings(payloadHash)
  )
  handle('agentCredentials:resetSecrets', () => resetAgentCredentialSecrets())
}
