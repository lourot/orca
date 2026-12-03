import { useEffect, type RefObject } from 'react'
import type { PaneManager } from '@/lib/pane-manager/pane-manager'
import { terminalDictationText } from '../dictation/dictation-agent-disclaimer'
import { readDictationTerminalInsert } from '../dictation/dictation-control-events'
import { registerDictationTerminalSendTarget } from '../dictation/dictation-terminal-send-target'
import { captureTerminalDictationSend } from './dictation-terminal-send'
import type { PtyTransport } from './pty-transport-types'
import { handleTerminalProgrammaticTextPaste } from './terminal-programmatic-text-paste'

/** Owns targeted dictation delivery without changing focus in background tabs. */
export function useTerminalPaneDictation({
  tabId,
  managerRef,
  paneTransportsRef,
  isActiveRef
}: {
  tabId: string
  managerRef: RefObject<PaneManager | null>
  paneTransportsRef: RefObject<Map<number, PtyTransport>>
  isActiveRef: RefObject<boolean>
}): void {
  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }
    const unregisterSendTarget = registerDictationTerminalSendTarget(tabId, (paneId) =>
      captureTerminalDictationSend({
        tabId,
        paneId,
        getManager: () => managerRef.current,
        getPaneTransports: () => paneTransportsRef.current
      })
    )
    const onDictationInsert = (event: Event): void => {
      const insert = readDictationTerminalInsert(event)
      if (!insert) {
        return
      }
      const { text, agentText, tabId: targetTabId, paneId: requestedPaneId } = insert
      // Late polished text still belongs to its original tab; untargeted events need the active tab.
      if (targetTabId ? targetTabId !== tabId : !isActiveRef.current) {
        return
      }
      const delivered = handleTerminalProgrammaticTextPaste({
        detail: {
          tabId,
          text,
          ...(typeof requestedPaneId === 'number' ? { paneId: requestedPaneId } : {})
        },
        tabId,
        getManager: () => managerRef.current,
        getPaneTransports: () => paneTransportsRef.current,
        focusAfterPaste: isActiveRef.current,
        textForPane: (bracketedPasteMode) =>
          terminalDictationText(text, agentText, bracketedPasteMode)
      })
      // Cancelling acknowledges ownership so insertion does not also copy to the clipboard.
      if (delivered) {
        event.preventDefault()
      }
    }
    document.addEventListener('dictation:insertText', onDictationInsert)
    return () => {
      unregisterSendTarget()
      document.removeEventListener('dictation:insertText', onDictationInsert)
    }
  }, [isActiveRef, managerRef, paneTransportsRef, tabId])
}
