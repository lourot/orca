import type { Repo } from '../../../../shared/repo-types'
import type { AddRepoExistingWorkspaceSource } from '../../../../shared/telemetry-events'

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

export type AddProjectMenuAction = 'browse' | 'clone' | 'create'

export type AddRepoDialogEntryRequest =
  | {
      id: number
      kind: 'clone' | 'create' | 'browse-runtime'
      hostId: ExecutionHostId | null
    }
  | {
      id: number
      kind: 'picked-local-paths'
      paths: readonly string[]
      hostId: ExecutionHostId
    }
  | {
      id: number
      kind: 'picked-wsl-host-path'
      hostId: ExecutionHostId
      path: string
    }
  | {
      id: number
      kind: 'wsl-windows-drive-refusal'
      hostId: ExecutionHostId
      refusal: WslHostWindowsDriveRefusal
    }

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
