import { normalizeWorkspaceColorTag } from './workspace-color-tag'

/** Qualify projects before other filters can remove their colored workspace. */
export function buildColoredProjectPredicate<
  T extends { isArchived?: boolean; colorTag?: string | null }
>(rows: readonly T[], projectKeyOf: (row: T) => string): (row: T) => boolean {
  const projects = new Set(
    rows
      .filter((row) => !row.isArchived && normalizeWorkspaceColorTag(row.colorTag) !== null)
      .map(projectKeyOf)
  )
  return (row) => projects.has(projectKeyOf(row))
}
