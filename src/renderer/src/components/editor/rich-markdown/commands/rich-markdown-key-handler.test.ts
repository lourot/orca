// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/react'

import { createRichMarkdownEditorCodec } from '../document/rich-markdown-source-transport'
import { createRichMarkdownExtensions } from '../schema/rich-markdown-extensions'
import { createRichMarkdownKeyHandler } from './rich-markdown-key-handler'
import type { KeyHandlerContext } from './rich-markdown-key-handler-context'

const noop = (): void => {}

function pressEnterInEmptySlashMenuTableCell(): {
  handled: boolean
  cellParagraphs: number
  cursorRow: number
} {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const editor = new Editor({
    element: root,
    extensions: createRichMarkdownExtensions({ codec: createRichMarkdownEditorCodec() }),
    content: '<table><tr><th><p>Head</p></th></tr><tr><td><p>/été</p></td></tr></table>'
  })
}

function caretAtText(editor: Editor, text: string): number {
  let position: number | null = null
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText || node.text !== text) {
      return true
    }
    position = pos
    return false
  })

  if (position === null) {
    throw new Error(`Expected cell text: ${text}`)
  }

  return position
}

function firstEmptyParagraphPosition(editor: Editor): number {
  let position: number | null = null
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.content.size === 0) {
      position = pos + 1
      return false
    }

    return true
  })

  if (position === null) {
    throw new Error('Expected an empty paragraph in the test document')
  }

  return position
}

function keyEvent(
  key: string,
  overrides: Partial<KeyboardEvent> = {}
): KeyboardEvent & { preventDefault: ReturnType<typeof vi.fn> } {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    isComposing: false,
    preventDefault: vi.fn(),
    ...overrides
  } as KeyboardEvent & { preventDefault: ReturnType<typeof vi.fn> }
}

function createContext(editor: Editor, typedMarker: boolean): KeyHandlerContext {
  return {
    isMac: true,
    filePath: '/repo/notes.md',
    editorRef: { current: editor },
    rootRef: { current: null },
    lastCommittedMarkdownRef: { current: '' },
    originalSourceRef: { current: '' },
    baseCanonicalRef: { current: '' },
    reconcileRoundTripRef: { current: () => null },
    onContentChangeRef: { current: vi.fn() },
    onSaveRef: { current: vi.fn() },
    isEditingLinkRef: { current: false },
    slashMenuRef: { current: null },
    filteredSlashCommandsRef: { current: [] },
    selectedCommandIndexRef: { current: 0 },
    docLinkMenuRef: { current: null },
    filteredDocLinkRowsRef: { current: [] },
    selectedDocLinkIndexRef: { current: 0 },
    handleLocalImagePickRef: { current: vi.fn() },
    handleEmojiPickRef: { current: vi.fn() },
    typedEmptyOrderedListMarkerRef: { current: typedMarker },
    flushPendingSerialization: vi.fn(),
    openSearchRef: { current: vi.fn() },
    linkBubbleOwnerId: 'test-owner',
    htmlSuperscriptLinkContext: {
      getSnapshot: () => ({
        sourceFilePath: '/repo/README.md',
        worktreeId: 'worktree-1',
        worktreeRoot: '/repo',
        sourceOwner: { kind: 'local' as const },
        version: 0
      }),
      subscribe: () => () => {},
      update: () => {}
    },
    openAnnotationPopoverRef: { current: vi.fn(() => true) },
    setIsEditingLink: vi.fn(),
    setLinkBubble: vi.fn(),
    setSelectedCommandIndex: vi.fn(),
    setSelectedDocLinkIndex: vi.fn(),
    setSlashMenu: vi.fn(),
    setDocLinkMenu: vi.fn()
  }
}

function emptyTopLevelOrderedList(): JSONContent {
  return {
    type: 'doc',
    content: [
      {
        type: 'orderedList',
        attrs: { start: 1, type: null },
        content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }]
      }
    })
    editor.commands.setTextSelection(cellTextEnd)
    const ctx: KeyHandlerContext = {
      isMac: false,
      editorRef: { current: editor },
      rootRef: { current: root },
      lastCommittedMarkdownRef: { current: '' },
      originalSourceRef: { current: '' },
      baseCanonicalRef: { current: '' },
      reconcileRoundTripRef: { current: () => null },
      onContentChangeRef: { current: noop },
      onSaveRef: { current: noop },
      isEditingLinkRef: { current: false },
      slashMenuRef: { current: { query: 'été', from: 0, to: 0, left: 0, top: 0 } },
      filteredSlashCommandsRef: { current: [] },
      selectedCommandIndexRef: { current: 0 },
      docLinkMenuRef: { current: null },
      filteredDocLinkRowsRef: { current: [] },
      selectedDocLinkIndexRef: { current: 0 },
      handleLocalImagePickRef: { current: noop },
      handleEmojiPickRef: { current: noop },
      typedEmptyOrderedListMarkerRef: { current: false },
      flushPendingSerialization: () => false,
      openSearchRef: { current: noop },
      openAnnotationPopoverRef: { current: () => false },
      setIsEditingLink: noop,
      setLinkBubble: noop,
      setSelectedCommandIndex: noop,
      setSelectedDocLinkIndex: noop,
      setSlashMenu: noop,
      setDocLinkMenu: noop,
      linkBubbleOwnerId: 'test',
      htmlSuperscriptLinkContext: {
        getSnapshot: () => {
          throw new Error('unused')
        },
        subscribe: () => noop,
        update: noop
      }
    }
    const handled = createRichMarkdownKeyHandler(ctx)(
      editor.view,
      new KeyboardEvent('keydown', { key: 'Enter' })
    )
    const { $from } = editor.state.selection
    let cellParagraphs = 0
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'tableCell') {
        cellParagraphs += node.childCount
      }
    })
    return { handled, cellParagraphs, cursorRow: $from.index($from.depth - 3) }
  } finally {
    editor.destroy()
    root.remove()
  }
}

describe('createRichMarkdownKeyHandler', () => {
  it('lets table Enter run when the slash menu has no matches', () => {
    expect(pressEnterInEmptySlashMenuTableCell()).toEqual({
      handled: true,
      cellParagraphs: 2,
      cursorRow: 2
    })
  })
})
