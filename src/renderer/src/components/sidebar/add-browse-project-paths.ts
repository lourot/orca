import { isGitRepoKind } from '../../../../shared/repo-kind'
import type { Repo } from '../../../../shared/repo-types'
import type {
  BrowseAddedRepo,
  LocalPathAddResult
} from './project-admission/dialog/add-repo-dialog-types'
import { showSkippedBatchFoldersToast } from './project-admission/completion/add-repo-skipped-folders-toast'

/** Collect a folder pick before reviewing its Git projects together. */
export async function addBrowseProjectPaths({
  paths,
  addPath,
  isCurrent,
  review,
  complete
}: {
  paths: string[]
  addPath: (path: string, batch: boolean) => Promise<LocalPathAddResult>
  isCurrent: () => boolean
  review?: (projects: BrowseAddedRepo[]) => void
  complete: (repo: Repo) => Promise<void>
}): Promise<void> {
  const projects: BrowseAddedRepo[] = []
  let skippedCount = 0
  for (const path of paths) {
    const result = await addPath(path, paths.length > 1)
    if (!isCurrent()) {
      return
    }
    if (result.status === 'skipped') {
      skippedCount++
      continue
    }
    if (result.status !== 'completed') {
      return
    }
    if (isGitRepoKind(result.repo)) {
      projects.push({ repo: result.repo, selectedPath: path })
    }
  }
  if (skippedCount > 0) {
    showSkippedBatchFoldersToast()
  }
  if (projects.length > 0 && review) {
    review(projects)
  } else if (paths.length > 1 && projects[0]) {
    await complete(projects[0].repo)
  }
}
