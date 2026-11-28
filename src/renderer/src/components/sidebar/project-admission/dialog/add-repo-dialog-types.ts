import type { Repo } from '../../../../../../shared/repo-types'
import type { AddRepoExistingWorkspaceSource } from '../../../../../../shared/telemetry-events'

export type AddRepoDialogStep =
  | 'add'
  | 'clone'
  | 'remote'
  | 'server-path'
  | 'create'
  | 'nested'
  | 'base'

export type BrowseAddedRepo = { repo: Repo; selectedPath: string }

export type LocalPathAddResult =
  | { status: 'completed'; repo: Repo }
  | { status: 'cancelled' | 'paused' | 'skipped' }

export type ReviewBrowseBases = (
  projects: BrowseAddedRepo[],
  source: AddRepoExistingWorkspaceSource
) => void

export function defaultProjectGroupNameForPath(path: string): string {
  return (
    path
      .replace(/[\\/]+$/g, '')
      .split(/[\\/]/)
      .findLast(Boolean) ?? path
  )
}

export function createNestedRepoScanId(): string {
  return `nested-repo-scan-${Date.now()}-${Math.random().toString(36).slice(2)}`
}
