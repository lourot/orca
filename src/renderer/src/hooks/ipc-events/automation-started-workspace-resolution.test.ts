import { describe, expect, it } from 'vitest'
import { resolveStartedAutomationWorkspace } from './automation-started-workspace-resolution'
import type { Worktree } from '../../../../shared/worktree/types'

const ID = 'repo-1::/work/run-1'

function row(hostId: Worktree['hostId'], extra: Partial<Worktree> = {}): Worktree {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the resolver reads only identity and owner fields.
  return { id: ID, repoId: 'repo-1', path: '/work/run-1', hostId, ...extra } as Worktree
}

function state(rows: Worktree[], overrides: Record<string, unknown> = {}) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a minimal store projection for the resolver.
  return {
    worktreesByRepo: { 'repo-1': rows },
    folderWorkspaces: [],
    repos: [],
    runtimeEnvironments: [{ id: 'env-e', createdAt: 1, pairingRevision: 11 }],
    sshTargetGenerations: new Map([['box', 5]]),
    sshTargetsHydrated: true,
    sshStateByEnvironment: new Map([
      [
        'env-e',
        {
          connectionStates: new Map(),
          targetLabels: new Map(),
          targetGenerations: new Map([['box', 7]]),
          removedTargetLabels: new Map(),
          targetsHydrated: true
        }
      ]
    ]),
    ...overrides
  } as never
}

const desktopSelf = {
  authority: { kind: 'desktop' as const },
  startedRun: { runId: 'run-1', workspaceId: ID, owner: { selector: { kind: 'self' as const } } }
}
const runtimeSelf = {
  authority: { kind: 'runtime' as const, environmentId: 'env-e', pairingRevision: 11 },
  startedRun: desktopSelf.startedRun
}

describe('resolveStartedAutomationWorkspace', () => {
  it('maps desktop self and runtime self to their own same-id rows', () => {
    const rows = [row('local'), row('runtime:env-e')]
    expect(resolveStartedAutomationWorkspace(state(rows), desktopSelf)).toMatchObject({
      kind: 'ready',
      hostId: 'local'
    })
    expect(resolveStartedAutomationWorkspace(state(rows), runtimeSelf)).toMatchObject({
      kind: 'ready',
      hostId: 'runtime:env-e'
    })
  })

  it('waits for a workspace row that has not arrived yet', () => {
    expect(resolveStartedAutomationWorkspace(state([]), desktopSelf)).toEqual({ kind: 'waiting' })
  })

  it('drops a start once the runtime was re-paired', () => {
    const repaired = state([row('runtime:env-e')], {
      runtimeEnvironments: [{ id: 'env-e', createdAt: 1, pairingRevision: 12 }]
    })
    expect(resolveStartedAutomationWorkspace(repaired, runtimeSelf).kind).toBe('discarded')
  })

  it('checks a desktop SSH owner against its current target generation', () => {
    const ssh = (targetGeneration: number) => ({
      authority: { kind: 'desktop' as const },
      startedRun: {
        ...desktopSelf.startedRun,
        owner: { selector: { kind: 'ssh' as const, targetId: 'box', targetGeneration } }
      }
    })
    const rows = [row('ssh:box')]
    expect(resolveStartedAutomationWorkspace(state(rows), ssh(5)).kind).toBe('ready')
    expect(resolveStartedAutomationWorkspace(state(rows), ssh(6)).kind).toBe('discarded')
    const unhydrated = state(rows, { sshTargetGenerations: new Map(), sshTargetsHydrated: false })
    expect(resolveStartedAutomationWorkspace(unhydrated, ssh(5))).toEqual({ kind: 'waiting' })
  })

  it('discards rather than guesses between two same-host copies', () => {
    const rows = [row('local'), row('local', { path: '/other/run-1' })]
    expect(resolveStartedAutomationWorkspace(state(rows), desktopSelf).kind).toBe('discarded')
  })

  it('never resolves an orphan owner', () => {
    const orphan = {
      ...desktopSelf,
      startedRun: { ...desktopSelf.startedRun, owner: { selector: { kind: 'orphan' as const } } }
    }
    expect(resolveStartedAutomationWorkspace(state([row('local')]), orphan).kind).toBe('discarded')
  })
})
