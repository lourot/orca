import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import {
  inheritableWorktreeTags,
  swapInheritedWorktreeTags
} from '../../../../shared/worktree/worktree-tag-inheritance'
import { worktreeTagKey } from '../../../../shared/worktree/worktree-tags'

/** Composer tags, seeded from the selected repo's primary checkout and swapped when the repo changes. */
export function useComposerTagsState(args: {
  draftTags: string[] | undefined
  /** Git repo the worktree will be created in; null for folder workspaces, which inherit nothing. */
  repoId: string | null
}) {
  const { repoId } = args
  const primaryTags = useAppStore((state) =>
    repoId
      ? selectWorktreesByRepo(state)[repoId]?.find((worktree) => worktree.isMainWorktree)?.tags
      : undefined
  )
  const inherited = useMemo(() => inheritableWorktreeTags(primaryTags), [primaryTags])
  // Why a content key: a worktree refresh yields a new array, which must not re-add a tag the user removed.
  const inheritedKey = inherited.map(worktreeTagKey).join('\n')
  const [tags, setTags] = useState<string[]>(() => args.draftTags ?? inherited)
  const appliedRef = useRef({ key: inheritedKey, tags: inherited })

  useEffect(() => {
    const previous = appliedRef.current
    if (previous.key === inheritedKey) {
      return
    }
    appliedRef.current = { key: inheritedKey, tags: inherited }
    setTags((current) => swapInheritedWorktreeTags(current, previous.tags, inherited))
  }, [inherited, inheritedKey])

  return [tags, setTags] as const
}
