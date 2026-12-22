import type { Editor } from '@tiptap/react'
import { requestEditorSnippet } from '@/lib/editor/snippets/editor-snippet-picker-request'
import {
  editorSnippetVariables,
  resolveEditorSnippetText
} from '@/lib/editor/snippets/editor-snippet-text'
import type { EditorSnippet } from '@/lib/editor/snippets/editor-snippet-file'
import { editorShortcutMatches } from '../../commands/editor-shortcuts'
import { flushPendingProseMirrorSelection } from '../review/rich-markdown-selection-flush'
import type { KeyHandlerContext } from './rich-markdown-key-handler-context'

function insertSnippet(editor: Editor, filePath: string, snippet: EditorSnippet): void {
  const { from, to } = editor.state.selection
  const text = resolveEditorSnippetText(
    snippet.body,
    editorSnippetVariables({
      filePath,
      selectedText: editor.state.doc.textBetween(from, to, '\n'),
      now: new Date()
    })
  )
  const chain = editor.chain().focus()
  // Code blocks hold literal text; parsing Markdown there would split the block.
  if (editor.isActive('codeBlock')) {
    chain.insertContent({ type: 'text', text }).run()
    return
  }
  // Parse as Markdown so headings, lists and `- [ ]` tasks become rich nodes in one undo step.
  chain.insertContent(text, { contentType: 'markdown' }).run()
}

/**
 * Insert Snippet in rich Markdown. Rich text has no snippet session, so tab stops collapse to
 * their default text and the cursor lands after the inserted content.
 */
export function handleRichMarkdownInsertSnippetShortcut(
  ctx: KeyHandlerContext,
  event: KeyboardEvent
): boolean {
  if (event.repeat || !editorShortcutMatches('editor.insertSnippet', event)) {
    return false
  }
  const editor = ctx.editorRef.current
  if (!editor?.isEditable) {
    return false
  }
  // Commit a pending mouse selection before blur so insertion replaces what the user sees selected.
  flushPendingProseMirrorSelection(editor)
  const opened = requestEditorSnippet(
    'markdown',
    (snippet) => {
      if (ctx.editorRef.current === editor && !editor.isDestroyed) {
        insertSnippet(editor, ctx.filePath, snippet)
      }
    },
    () => {
      if (!editor.isDestroyed) {
        editor.commands.focus()
      }
    }
  )
  if (!opened) {
    return false
  }
  event.preventDefault()
  return true
}
