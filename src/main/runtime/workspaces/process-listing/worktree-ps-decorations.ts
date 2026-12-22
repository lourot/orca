import { normalizeWorkspaceColorTag } from '../../../../shared/workspace-color-tag'

/** What a phone row draws besides its status: the workspace color, and the tags when any are set. */
export function worktreePsDecorations(colorTag: unknown, tags: string[] | undefined) {
  return { colorTag: normalizeWorkspaceColorTag(colorTag), ...(tags?.length ? { tags } : {}) }
}
