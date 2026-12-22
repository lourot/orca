// @protected-copy: a plugin language pack must not reword what the owner is asked to approve.
import { defineMethod, InvalidArgumentError, notShared } from '../../core'
import { AgentCredentialBindingRequestParams } from '../../../../../shared/rpc-contract/agent-credential-params'
import type {
  AgentCredentialBindingRequestResult,
  AgentCredentialProfileView,
  AgentCredentialsShowResult
} from '../../../../../shared/agent-credentials-types'
import {
  getAgentCredentialsSnapshot,
  setRepoAgentCredentialBinding
} from '../../../../agent-credentials/agent-credential-store'
import { assertAgentCredentialRepo } from '../../../../agent-credentials/agent-credential-repo-scope'
import { requestOwnerApproval } from '../../../../owner-approval/owner-approval'
import { translateMain } from '../../../../i18n/main-i18n'

// One sheet at a time on this host, so an agent cannot stack requests.
let pendingRequest = false

function resolveProfile(
  profiles: readonly AgentCredentialProfileView[],
  selector: string | null
): AgentCredentialProfileView | null {
  if (selector === null) {
    return null
  }
  const byId = profiles.find((profile) => profile.id === selector)
  if (byId) {
    return byId
  }
  if (selector === 'none') {
    return null
  }
  const byName = profiles.filter((profile) => profile.name === selector)
  if (byName.length > 1) {
    throw new InvalidArgumentError(
      `Several profiles are named ${selector}; pass one id: ${byName.map((p) => p.id).join(', ')}.`
    )
  }
  if (byName.length === 0) {
    throw new InvalidArgumentError(
      `Profile ${selector} was not found. Run \`orca agent-credentials show\` to list profiles.`
    )
  }
  return byName[0]
}

function boundProfileId(bindings: Record<string, string>, repoId: string): string | null {
  return Object.hasOwn(bindings, repoId) ? bindings[repoId] : null
}

function profileLabel(profile: { name: string } | undefined | null): string {
  return profile?.name ?? translateMain('agentCredentials.bindingRequest.noProfile', 'none')
}

export const AGENT_CREDENTIAL_METHODS = [
  defineMethod({
    name: 'agentCredentials.show',
    ...notShared('workspace'),
    params: null,
    /** Names, profiles and bindings only; the snapshot never carries a credential value. */
    handler: (_params, { runtime }): AgentCredentialsShowResult => {
      const snapshot = getAgentCredentialsSnapshot()
      const boundIds = new Set(Object.keys(snapshot.bindings))
      const boundRepos: AgentCredentialsShowResult['boundRepos'] = {}
      for (const repo of runtime.listRepos()) {
        if (boundIds.has(repo.id)) {
          boundRepos[repo.id] = { displayName: repo.displayName, path: repo.path }
        }
      }
      return {
        ...snapshot,
        review: snapshot.review ? { unparseable: snapshot.review.unparseable } : null,
        boundRepos
      }
    }
  }),
  defineMethod({
    name: 'agentCredentials.requestBinding',
    ...notShared('settings-write'),
    params: AgentCredentialBindingRequestParams,
    /** Applies only after the owner approves in the window; no caller can supply its own approval. */
    handler: async (params, context): Promise<AgentCredentialBindingRequestResult> => {
      // Why local CLI only: paired devices and windows have their person use Settings instead.
      if (context.caller?.kind !== 'local-cli' || context.plugin) {
        throw Object.assign(
          new Error('Only the local orca CLI can request an agent-credential binding.'),
          { code: 'forbidden' }
        )
      }
      const repo = await context.runtime.showRepo(params.repo)
      assertAgentCredentialRepo(repo)
      const snapshot = getAgentCredentialsSnapshot()
      const target = resolveProfile(snapshot.profiles, params.profile)
      if (snapshot.status !== 'ready') {
        throw new Error('Approve or reset agent credentials in Settings → Agents first.')
      }
      const currentId = boundProfileId(snapshot.bindings, repo.id)
      const targetId = target?.id ?? null
      if (currentId === targetId) {
        return { status: 'unchanged', binding: { repoId: repo.id, profileId: currentId } }
      }
      if (pendingRequest) {
        return { status: 'busy' }
      }
      pendingRequest = true
      try {
        const current = snapshot.profiles.find((profile) => profile.id === currentId)
        const answer = await requestOwnerApproval({
          message: translateMain(
            'agentCredentials.bindingRequest.message',
            'An agent asks to change agent credentials'
          ),
          detail: translateMain(
            'agentCredentials.bindingRequest.detail',
            "{{repo}}: {{from}} → {{to}}. Agents in this project get the new profile's values from their next launch.",
            { repo: repo.displayName, from: profileLabel(current), to: profileLabel(target) }
          ),
          confirmLabel: translateMain('agentCredentials.bindingRequest.confirm', 'Change'),
          touchIdReason: translateMain(
            'agentCredentials.bindingRequest.touchIdReason',
            'change agent credentials for {{repo}}',
            { repo: repo.displayName }
          ),
          signal: context.signal
        })
        if (answer !== 'approved') {
          return { status: answer }
        }
        await setRepoAgentCredentialBinding(repo.id, targetId)
      } finally {
        pendingRequest = false
      }
      const profileId = boundProfileId(getAgentCredentialsSnapshot().bindings, repo.id)
      return { status: 'approved', binding: { repoId: repo.id, profileId } }
    }
  })
]
