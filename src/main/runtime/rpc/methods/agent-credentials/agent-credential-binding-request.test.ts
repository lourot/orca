import '../../dispatch/testing/unused-default-rpc-methods.test-fixture'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { RpcDispatchStreamingOptions } from '../../dispatch/dispatcher-stream-options'
import { RpcDispatcher } from '../../dispatcher'
import { AGENT_CREDENTIAL_METHODS } from './agent-credential-binding-request'
import { requestOwnerApproval } from '../../../../owner-approval/owner-approval'
import {
  getAgentCredentialsSnapshot,
  setRepoAgentCredentialBinding
} from '../../../../agent-credentials/agent-credential-store'
import type { AgentCredentialsSnapshot } from '../../../../../shared/agent-credentials-types'
import type { Repo } from '../../../../../shared/repository/repo-types'

vi.mock('../../../../owner-approval/owner-approval', () => ({ requestOwnerApproval: vi.fn() }))
vi.mock('../../../../agent-credentials/agent-credential-store', () => ({
  getAgentCredentialsSnapshot: vi.fn(),
  setRepoAgentCredentialBinding: vi.fn()
}))
vi.mock('../../../../i18n/main-i18n', () => ({
  translateMain: (_key: string, fallback: string) => fallback
}))

const repos: Record<string, Repo> = {
  local: { id: 'repo-local', path: '/r/local', displayName: 'Local', badgeColor: '', addedAt: 0 },
  folder: {
    id: 'repo-folder',
    path: '/r/folder',
    displayName: 'Folder',
    badgeColor: '',
    addedAt: 0,
    kind: 'folder'
  },
  ssh: {
    id: 'repo-ssh',
    path: '/r/ssh',
    displayName: 'Ssh',
    badgeColor: '',
    addedAt: 0,
    connectionId: 'conn-1'
  },
  remote: {
    id: 'repo-remote',
    path: '/r/remote',
    displayName: 'Remote',
    badgeColor: '',
    addedAt: 0,
    executionHostId: 'runtime:paired'
  }
}

let snapshot: AgentCredentialsSnapshot

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the dispatcher reads getRuntimeId; the methods read showRepo and listRepos.
const runtime = {
  getRuntimeId: () => 'host',
  showRepo: async (selector: string) => {
    const repo = repos[selector]
    if (!repo) {
      throw new Error('repo_not_found')
    }
    return repo
  },
  listRepos: () => Object.values(repos)
} as unknown as OrcaRuntimeService

const dispatcher = new RpcDispatcher({ runtime, methods: AGENT_CREDENTIAL_METHODS })

function requestBinding(
  params: { repo: string; profile: string | null },
  options: RpcDispatchStreamingOptions = { caller: { kind: 'local-cli' } }
) {
  return dispatcher.dispatch(
    { id: 'r', authToken: 't', method: 'agentCredentials.requestBinding', params },
    options
  )
}

beforeEach(() => {
  vi.mocked(requestOwnerApproval).mockReset()
  vi.mocked(setRepoAgentCredentialBinding).mockReset()
  snapshot = {
    status: 'ready',
    variables: [],
    profiles: [
      { id: 'p1', name: 'one', description: '', valuesSet: [] },
      { id: 'p2', name: 'two', description: '', valuesSet: [] }
    ],
    bindings: { 'repo-local': 'p1' },
    review: null
  }
  vi.mocked(getAgentCredentialsSnapshot).mockImplementation(() => structuredClone(snapshot))
  vi.mocked(setRepoAgentCredentialBinding).mockImplementation(async (repoId, profileId) => {
    snapshot.bindings[repoId] = profileId as string
  })
})

describe('agentCredentials.requestBinding', () => {
  it.each<[string, RpcDispatchStreamingOptions]>([
    ['desktop window', { caller: { kind: 'desktop' } }],
    ['paired device person', { caller: { kind: 'paired-device', deviceId: 'd1' } }],
    ['paired device agent', { caller: { kind: 'paired-device', deviceId: 'd1', agent: true } }],
    ['plugin relaying the CLI', { caller: { kind: 'local-cli' }, plugin: { key: 'k', name: 'n' } }]
  ])('refuses a %s caller before asking anyone', async (_label, options) => {
    vi.mocked(requestOwnerApproval).mockResolvedValue('approved')
    expect(await requestBinding({ repo: 'local', profile: 'two' }, options)).toMatchObject({
      ok: false,
      error: { code: 'forbidden' }
    })
    expect(requestOwnerApproval).not.toHaveBeenCalled()
    expect(setRepoAgentCredentialBinding).not.toHaveBeenCalled()
  })

  it.each(['folder', 'ssh', 'remote'])('refuses the %s repo before asking anyone', async (repo) => {
    vi.mocked(requestOwnerApproval).mockResolvedValue('approved')
    expect(await requestBinding({ repo, profile: 'two' })).toMatchObject({ ok: false })
    expect(requestOwnerApproval).not.toHaveBeenCalled()
    expect(setRepoAgentCredentialBinding).not.toHaveBeenCalled()
  })

  it('refuses unsigned bindings before asking anyone', async () => {
    snapshot.status = 'needs-approval'
    vi.mocked(requestOwnerApproval).mockResolvedValue('approved')
    expect(await requestBinding({ repo: 'local', profile: 'two' })).toMatchObject({ ok: false })
    expect(requestOwnerApproval).not.toHaveBeenCalled()
    expect(setRepoAgentCredentialBinding).not.toHaveBeenCalled()
  })

  it.each(['denied', 'unavailable', 'timed-out'] as const)(
    'changes nothing when the owner answer is %s',
    async (answer) => {
      vi.mocked(requestOwnerApproval).mockResolvedValue(answer)
      expect(await requestBinding({ repo: 'local', profile: 'two' })).toMatchObject({
        ok: true,
        result: { status: answer }
      })
      expect(setRepoAgentCredentialBinding).not.toHaveBeenCalled()
    }
  )

  it('applies exactly the approved binding, resolving the profile by name', async () => {
    vi.mocked(requestOwnerApproval).mockResolvedValue('approved')
    expect(await requestBinding({ repo: 'local', profile: 'two' })).toMatchObject({
      ok: true,
      result: { status: 'approved', binding: { repoId: 'repo-local', profileId: 'p2' } }
    })
    expect(setRepoAgentCredentialBinding).toHaveBeenCalledTimes(1)
    expect(setRepoAgentCredentialBinding).toHaveBeenCalledWith('repo-local', 'p2')
  })

  it('refuses a second request while the owner is still answering the first', async () => {
    let answer: (value: 'approved') => void = () => {}
    vi.mocked(requestOwnerApproval).mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve
      })
    )
    const first = requestBinding({ repo: 'local', profile: 'two' })
    await vi.waitFor(() => expect(requestOwnerApproval).toHaveBeenCalledTimes(1))
    expect(await requestBinding({ repo: 'local', profile: null })).toMatchObject({
      ok: true,
      result: { status: 'busy' }
    })
    answer('approved')
    expect(await first).toMatchObject({ ok: true, result: { status: 'approved' } })
    expect(requestOwnerApproval).toHaveBeenCalledTimes(1)
    expect(setRepoAgentCredentialBinding).toHaveBeenCalledTimes(1)
  })
})
