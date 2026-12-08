import React from 'react'
import type { Repo } from '../../../../../../shared/repo-types'
import { ProjectActivityTitle } from '../../ProjectActivityIndicator'
import {
  ProjectRemoteDivergenceIndicator,
  ProjectUncommittedChangesIndicator
} from '../../UncommittedChangesIndicator'
import type { SectionHeaderRowContext } from './section-header-row-context'

/** A header's name, dimmed by agent activity for a project, and the project's uncommitted-changes
 *  and remote ahead/behind dots. */
export function SectionHeaderTitle({
  label,
  repo,
  repoSignals
}: {
  label: string
  /** Set on project headers only. */
  repo: Repo | undefined
  repoSignals: Pick<SectionHeaderRowContext, 'dirtyRepoIds' | 'upstreamDivergentRepoIds'>
}): React.JSX.Element {
  return (
    <>
      {repo ? (
        <ProjectActivityTitle repoId={repo.id} label={label} />
      ) : (
        <div className="min-w-0 truncate text-[13px] font-semibold leading-4" title={label}>
          {label}
        </div>
      )}
      <ProjectUncommittedChangesIndicator
        hasUncommittedChanges={!!repo && repoSignals.dirtyRepoIds.has(repo.id)}
      />
      <ProjectRemoteDivergenceIndicator
        hasRemoteDivergence={!!repo && repoSignals.upstreamDivergentRepoIds.has(repo.id)}
      />
    </>
  )
}
