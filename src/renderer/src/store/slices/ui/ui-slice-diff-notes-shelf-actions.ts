import type { UISlice, UISliceGet, UISliceSet } from './ui-slice-contract'

/** Reveal requests for the Source Control notes shelf, consumed once by the matching worktree. */
export function createUiDiffNotesShelfActions(
  set: UISliceSet,
  get: UISliceGet
): Pick<
  UISlice,
  | 'diffNotesShelfRevealRequest'
  | 'requestDiffNotesShelfReveal'
  | 'consumeDiffNotesShelfRevealRequest'
> {
  return {
    diffNotesShelfRevealRequest: null,
    requestDiffNotesShelfReveal: (worktreeId) => {
      get().setRightSidebarTab('source-control')
      get().setRightSidebarOpen(true)
      set({ diffNotesShelfRevealRequest: { worktreeId, issuedAt: Date.now() } })
    },
    consumeDiffNotesShelfRevealRequest: (worktreeId) =>
      set((s) =>
        s.diffNotesShelfRevealRequest?.worktreeId === worktreeId
          ? { diffNotesShelfRevealRequest: null }
          : s
      )
  }
}
