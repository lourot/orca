import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { yieldToEventLoop } from '../../../../shared/event-loop-yield'
import { getUtf8ChunkEndIndex } from '../../../../shared/utf8-byte-limits'
import {
  TEXT_CONTROL_PASTE_CHUNK_MAX_BYTES,
  TEXT_CONTROL_PASTE_DIRECT_MAX_BYTES,
  TEXT_CONTROL_PASTE_MAX_BYTES,
  measureTextControlPasteByteLength,
  measureTextControlPasteByteLengthWithYield,
  pasteTextIntoTextControl
} from '@/lib/text-control-paste'
import { DICTATION_FOCUS_INPUT_EVENT } from './dictation-control-events'

export type DictationInsertionTarget =
  | { kind: 'composer'; insert: (text: string) => void }
  | { kind: 'terminal'; tabId: string; paneId: number }
  | { kind: 'text'; element: HTMLInputElement | HTMLTextAreaElement }
  | { kind: 'contentEditable'; element: HTMLElement }

const composerTargets = new WeakMap<HTMLElement, (text: string) => void>()

/** A late transcript lands in the composer's draft even after focus left its editor. */
export function registerDictationComposerTarget(
  root: HTMLElement,
  insert: (text: string) => void
): () => void {
  composerTargets.set(root, insert)
  return () => {
    if (composerTargets.get(root) === insert) {
      composerTargets.delete(root)
    }
  }
}

export function captureInsertionTarget(): DictationInsertionTarget | null {
  const focused = readFocusedInsertionTarget()
  if (focused) {
    return focused
  }
  document.dispatchEvent(new Event(DICTATION_FOCUS_INPUT_EVENT))
  return readFocusedInsertionTarget()
}

function readFocusedInsertionTarget(): DictationInsertionTarget | null {
  const activeElement = document.activeElement

  if (!activeElement) {
    return null
  }

  for (let root: Element | null = activeElement; root; root = root.parentElement) {
    const insert = root instanceof HTMLElement ? composerTargets.get(root) : undefined
    if (insert) {
      return { kind: 'composer', insert }
    }
  }

  if (activeElement.classList.contains('xterm-helper-textarea')) {
    const paneElement = activeElement.closest('.pane[data-pane-id]') as HTMLElement | null
    const tabElement = activeElement.closest('[data-terminal-tab-id]') as HTMLElement | null
    const paneId = Number(paneElement?.dataset.paneId)
    const tabId = tabElement?.dataset.terminalTabId
    if (tabId && Number.isFinite(paneId)) {
      return { kind: 'terminal', tabId, paneId }
    }
    return null
  }

  if (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement) {
    return { kind: 'text', element: activeElement }
  }

  if (activeElement instanceof HTMLElement && activeElement.isContentEditable) {
    return { kind: 'contentEditable', element: activeElement }
  }

  return null
}

/**
 * Inserts dictated text into its target. `agentText`, the same words wrapped for an agent, replaces
 * `text` where the target can take it; a terminal decides per pane (see `terminalDictationText`).
 */
export function insertText(
  text: string,
  target: DictationInsertionTarget,
  agentText?: string
): void {
  const preferred = agentText ?? text
  if (target.kind === 'composer') {
    target.insert(preferred)
    return
  }
  if (target.kind === 'terminal') {
    // The target tab's listener cancels the event once a pane takes the text.
    const notDelivered = document.dispatchEvent(
      new CustomEvent('dictation:insertText', {
        cancelable: true,
        detail: { text, agentText, tabId: target.tabId, paneId: target.paneId }
      })
    )
    if (notDelivered) {
      copyUndeliveredDictation(preferred)
    }
    return
  }

  if (target.kind === 'text') {
    const element = target.element
    if (!element.isConnected) {
      copyUndeliveredDictation(preferred)
      return
    }
    void pasteTextIntoTextControl(element, preferred, {
      source: 'programmatic',
      inputType: 'insertText',
      canContinue: (candidate) => candidate.ownerDocument.activeElement === candidate
    }).then(
      (result) => {
        if (result.status !== 'pasted' && result.reason !== 'empty') {
          copyUndeliveredDictation(preferred)
        }
      },
      () => copyUndeliveredDictation(preferred)
    )
    return
  }

  if (target.kind === 'contentEditable') {
    void insertTextIntoContentEditableTarget(target.element, preferred).then(
      (inserted) => {
        if (!inserted) {
          copyUndeliveredDictation(preferred)
        }
      },
      () => copyUndeliveredDictation(preferred)
    )
  }
}

/** Preserves words when delivery failed or its acknowledgement is uncertain. */
export function copyUndeliveredDictation(text: string, uncertain = false): void {
  void window.api.ui.writeClipboardText(text).then(
    () =>
      toast.message(
        uncertain
          ? translate(
              'dictation.insert.unconfirmedCopied',
              'Could not confirm dictation delivery. The text was copied to the clipboard. Check the original terminal before sending again.'
            )
          : translate(
              'dictation.insert.copiedToClipboard',
              'Could not insert the dictated text, so it was copied to the clipboard.'
            )
      ),
    () =>
      toast.error(
        uncertain
          ? translate(
              'dictation.insert.unconfirmedLost',
              'Could not confirm dictation delivery or copy the text. Check the original terminal before sending again.'
            )
          : translate(
              'dictation.insert.lost',
              'Could not insert the dictated text or copy it to the clipboard.'
            )
      )
  )
}

function findClosestEditorElement(element: HTMLElement): HTMLElement | null {
  return element.closest('.ProseMirror, [contenteditable="true"]')
}

/** False when the editor lost focus or the text is too large, i.e. the words did not land. */
async function insertTextIntoContentEditableTarget(
  element: HTMLElement,
  text: string
): Promise<boolean> {
  const directByteLength = measureTextControlPasteByteLength(text, {
    stopAfterBytes: TEXT_CONTROL_PASTE_DIRECT_MAX_BYTES
  })
  if (directByteLength.byteLength === 0) {
    return true
  }
  if (!isContentEditableDictationTargetCurrent(element)) {
    return false
  }
  const editorElement = findClosestEditorElement(element) ?? element
  if (!directByteLength.exceededLimit) {
    insertContentEditableDictationChunk(element, editorElement, text)
    return true
  }

  const maxByteLength = await measureTextControlPasteByteLengthWithYield(text, {
    stopAfterBytes: TEXT_CONTROL_PASTE_MAX_BYTES
  })
  if (maxByteLength.exceededLimit) {
    return false
  }

  let textIndex = 0
  // Chunk paste-sized dictation while preserving editor beforeinput/input semantics.
  while (textIndex < text.length) {
    if (!isContentEditableDictationTargetCurrent(element)) {
      return false
    }
    const nextIndex = getUtf8ChunkEndIndex(text, textIndex, TEXT_CONTROL_PASTE_CHUNK_MAX_BYTES)
    if (
      !insertContentEditableDictationChunk(element, editorElement, text.slice(textIndex, nextIndex))
    ) {
      return true
    }
    textIndex = nextIndex
    if (textIndex < text.length) {
      await yieldToEventLoop()
    }
  }
  return true
}

function insertContentEditableDictationChunk(
  element: HTMLElement,
  editorElement: HTMLElement,
  text: string
): boolean {
  const beforeInput = new InputEvent('beforeinput', {
    bubbles: true,
    cancelable: true,
    inputType: 'insertText',
    data: text
  })
  if (!editorElement.dispatchEvent(beforeInput)) {
    return false
  }
  if (element.ownerDocument.execCommand?.('insertText', false, text) === true) {
    return true
  }
  const selection = element.ownerDocument.getSelection()
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0)
    range.deleteContents()
    const textNode = element.ownerDocument.createTextNode(text)
    range.insertNode(textNode)
    range.setStartAfter(textNode)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
  }
  editorElement.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
  )
  return true
}

function isContentEditableDictationTargetCurrent(element: HTMLElement): boolean {
  return element.isConnected && element.contains(element.ownerDocument.activeElement)
}
