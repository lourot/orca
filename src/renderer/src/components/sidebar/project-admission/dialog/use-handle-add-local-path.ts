import { useCallback } from 'react'
import { isGitRepoKind } from '../../../../../../shared/repository/repo-kind'
import type { AddRepoExistingWorkspaceSource } from '../../../../../../shared/telemetry/schemas/telemetry-property-schemas'
import { runWithFinally } from '@/lib/run-with-finally'
import type { ReviewBrowseBases } from './add-repo-dialog-types'
import type { LocalPathAddMode, LocalPathAddResult } from './add-repo-local-path-batch'

/**
 * Adds one local path in a fresh generation. With `reviewBase`, completion is deferred and a git
 * repo goes to the default-base review instead (Browse folder imports).
 */
export function useHandleAddLocalPath(input: {
  localAddGenRef: React.MutableRefObject<number>
  setIsAdding: (isAdding: boolean) => void
  addLocalPathForGeneration: (
    path: string,
    source: AddRepoExistingWorkspaceSource,
    gen: number,
    mode: LocalPathAddMode,
    deferCompletion: boolean
  ) => Promise<LocalPathAddResult>
  finishAddAttempt: (gen?: number) => void
  onBrowseReposReady?: ReviewBrowseBases
}) {
  const { localAddGenRef, setIsAdding, addLocalPathForGeneration, finishAddAttempt } = input
  const { onBrowseReposReady } = input
  return useCallback(
    async (
      path: string,
      source: AddRepoExistingWorkspaceSource,
      reviewBase = false,
      mode: LocalPathAddMode = 'single'
    ): Promise<LocalPathAddResult> => {
      const gen = ++localAddGenRef.current
      setIsAdding(true)
      return runWithFinally(
        async () => {
          const result = await addLocalPathForGeneration(path, source, gen, mode, reviewBase)
          if (
            reviewBase &&
            gen === localAddGenRef.current &&
            result.status === 'completed' &&
            isGitRepoKind(result.repo)
          ) {
            onBrowseReposReady?.([{ repo: result.repo, selectedPath: path }], source)
          }
          return result
        },
        () => finishAddAttempt(gen)
      )
    },
    [addLocalPathForGeneration, finishAddAttempt, localAddGenRef, onBrowseReposReady, setIsAdding]
  )
}
