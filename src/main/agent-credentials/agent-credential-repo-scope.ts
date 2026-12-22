import type { Repo } from '../../shared/repository/repo-types'

/** Bindings apply only to local git repos: launches elsewhere never receive credentials. */
export function assertAgentCredentialRepo(repo: Repo | undefined): asserts repo is Repo {
  if (
    !repo ||
    repo.kind === 'folder' ||
    repo.connectionId ||
    (repo.executionHostId && repo.executionHostId !== 'local')
  ) {
    throw new Error('Agent credentials apply to local repositories only.')
  }
}
