import { cn } from '@/lib/class-names'
import React from 'react'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { ProjectActivityTitle } from '../../ProjectActivityIndicator'

export { ProjectActivityHeatmap } from '../../ProjectActivityIndicator'
import {
  ProjectRemoteDivergenceIndicator,
  ProjectUncommittedChangesIndicator
} from '../../UncommittedChangesIndicator'
import type { SectionHeaderRowContext } from './section-header-row-context'

/** A header's name, dimmed by agent activity for a project, and the project's uncommitted-changes
 *  and remote ahead/behind dots. */
export function SectionTitle({
  label,
  repo,
  ctx: repoSignals,
  tone: toneClassName = 'font-semibold'
}: {
  label: string
  /** Weight and color of a non-project title (pinned headers are muted). */
  tone?: string
  /** Set on project headers only. */
  repo: Repo | undefined
  ctx: Pick<SectionHeaderRowContext, 'dirtyRepoIds' | 'upstreamDivergentRepoIds'>
}): React.JSX.Element {
  return (
    <>
      {repo ? (
        <ProjectActivityTitle repoId={repo.id} label={label} />
      ) : (
        <div className={cn('min-w-0 truncate text-[13px] leading-4', toneClassName)} title={label}>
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
