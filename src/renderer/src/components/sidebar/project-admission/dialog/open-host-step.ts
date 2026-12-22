import type { AddRepoDialogStep } from './add-repo-dialog-types'

/** Opens a step that needs a selected host, clearing that step's stale error first. */
export function openHostStep(
  hostId: string | null | undefined,
  step: AddRepoDialogStep,
  clearError: (error: null) => void,
  setStep: (step: AddRepoDialogStep) => void
): void {
  if (!hostId) {
    return
  }
  clearError(null)
  setStep(step)
}
