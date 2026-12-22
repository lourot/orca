import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getRepoExecutionHostId,
  type ParsedExecutionHost
} from '../../../../shared/execution-host/execution-host'
import {
  routeAddRepoBrowse,
  type AddRepoBrowseAuthorityActions
} from './project-admission/dialog/add-repo-browse-authority'
import type { AddRepoExistingWorkspaceSource } from '../../../../shared/telemetry/schemas/telemetry-property-schemas'
import type {
  AddRepoDialogStep,
  BrowseAddedRepo,
  ReviewBrowseBases
} from './project-admission/dialog/add-repo-dialog-types'
import type { CompleteGitRepoAdd } from './project-admission/completion/use-complete-git-repo-add'
import type { DroppedHostPath } from './project-admission/host-selection/add-repo-wsl-host-folder-picker'

export { AddRepoBaseReview } from './AddRepoBaseReview'

/** Pause Browse folder completion without affecting other import entry points. */
export function useBrowseBaseReview(
  setStep: (step: AddRepoDialogStep) => void,
  complete: CompleteGitRepoAdd,
  droppedHostPath?: DroppedHostPath | null
) {
  const [pending, setPending] = useState<{
    projects: BrowseAddedRepo[]
    source: AddRepoExistingWorkspaceSource
  } | null>(null)
  const browseOrigin = useRef(false)
  useEffect(() => {
    // A new drop supersedes an earlier Browse attempt, including a cancelled picker.
    if (droppedHostPath) {
      browseOrigin.current = false
    }
  }, [droppedHostPath])
  const browse = (
    host: ParsedExecutionHost | null,
    actions: AddRepoBrowseAuthorityActions
  ): void => {
    browseOrigin.current = true
    routeAddRepoBrowse(host, actions)
  }
  const reviewBrowseBases: ReviewBrowseBases = useCallback(
    (projects, source) => {
      setPending({ projects, source })
      setStep('base')
    },
    [setStep]
  )
  const clearBaseReview = useCallback(() => setPending(null), [])
  const resetBaseReview = useCallback(() => {
    setPending(null)
    browseOrigin.current = false
  }, [])
  const onComplete = async (): Promise<void> => {
    const first = pending?.projects[0]
    if (first && pending) {
      await complete(first.repo.id, pending.source, getRepoExecutionHostId(first.repo))
    }
  }
  /** Adds the Browse origin to a local-path add, so a Browse pick still gets its base review. */
  const withOrigin =
    <A, S, R>(add: (path: A, source: S, browseOrigin: boolean) => R) =>
    (path: A, source: S) =>
      add(path, source, browseOrigin.current)
  return {
    baseReview: pending ? { projects: pending.projects, onComplete } : null,
    browseOrigin,
    browse,
    reviewBrowseBases,
    withOrigin,
    resets: { clearBaseReview, resetBaseReview }
  }
}
