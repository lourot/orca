import { ipcRenderer } from 'electron'
import type { AgentCredentialsApi } from './agent-credentials-api'

export const agentCredentialsApi: AgentCredentialsApi = {
  get: () => ipcRenderer.invoke('agentCredentials:get'),
  setVariables: (variables) => ipcRenderer.invoke('agentCredentials:setVariables', variables),
  saveProfile: (input) => ipcRenderer.invoke('agentCredentials:saveProfile', input),
  removeProfile: (profileId) => ipcRenderer.invoke('agentCredentials:removeProfile', profileId),
  setValue: (profileId, variable, value) =>
    ipcRenderer.invoke('agentCredentials:setValue', profileId, variable, value),
  setRepoBinding: (repoId, profileId) =>
    ipcRenderer.invoke('agentCredentials:setRepoBinding', repoId, profileId),
  approveBindings: (payloadHash) =>
    ipcRenderer.invoke('agentCredentials:approveBindings', payloadHash),
  resetSecrets: () => ipcRenderer.invoke('agentCredentials:resetSecrets')
}
