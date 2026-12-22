import type { ComposerModalData } from './composer-modal-data'

/** Quick create ignores legacy prompt prefills; only a Backlog.md task seeds the editable draft. */
export function quickCreatePrompt(modalData: ComposerModalData): string {
  return modalData.taskSourceContext?.provider === 'backlog'
    ? (modalData.backlogTaskPrompt ?? '')
    : ''
}
