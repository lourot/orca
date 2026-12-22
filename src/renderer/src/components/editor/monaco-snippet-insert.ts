import { KeyCode, KeyMod, type editor, type IDisposable } from 'monaco-editor'
import { requestEditorSnippet } from '@/lib/editor/snippets/editor-snippet-picker-request'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { getEffectiveKeybindingsForAction } from '../../../../shared/keybindings/effective'
import { editorShortcutMatches } from './commands/editor-shortcuts'
import { monacoKeybindingFromOrca } from './monaco-keybinding-from-orca'

type MonacoSnippetController = { insert: (template: string) => void }

/**
 * Opens the snippet picker for this editor; Monaco's own snippet session supplies tab stops,
 * variables and one undo step. Returns false when nothing can be inserted or no picker is mounted.
 */
export function openMonacoSnippetPicker(
  editorInstance: editor.IStandaloneCodeEditor,
  isReadOnly: () => boolean
): boolean {
  const model = editorInstance.getModel()
  if (!model || isReadOnly()) {
    return false
  }
  return requestEditorSnippet(
    model.getLanguageId(),
    (snippet) => {
      // The tab may have switched files or unmounted while the picker was open.
      if (editorInstance.getModel() !== model) {
        return
      }
      editorInstance.focus()
      editorInstance
        .getContribution<MonacoSnippetController & editor.IEditorContribution>('snippetController2')
        ?.insert(snippet.body)
    },
    () => editorInstance.focus()
  )
}

function addInsertSnippetAction(
  editorInstance: editor.IStandaloneCodeEditor,
  isReadOnly: () => boolean
): IDisposable {
  const platform = getShortcutPlatform()
  const keybindings = getEffectiveKeybindingsForAction(
    'editor.insertSnippet',
    platform,
    useAppStore.getState().keybindings
  )
    .map((binding) => monacoKeybindingFromOrca(binding, platform, { KeyCode, KeyMod }))
    .filter((keybinding) => keybinding !== null)
  return editorInstance.addAction({
    id: 'orca.insertSnippet',
    label: translate('editor.snippets.title', 'Insert Snippet'),
    precondition: '!editorReadonly',
    // Shown next to the menu item; the capture listener below handles the key before Monaco does.
    keybindings,
    contextMenuGroupId: '1_modification',
    contextMenuOrder: 10,
    run: () => {
      openMonacoSnippetPicker(editorInstance, isReadOnly)
    }
  })
}

/** Insert Snippet in Monaco: the remappable shortcut and a context-menu item showing it. */
export function installMonacoInsertSnippet(
  editorInstance: editor.IStandaloneCodeEditor,
  isReadOnly: () => boolean
): () => void {
  const handleKeyDown = (event: KeyboardEvent): void => {
    if (!editorShortcutMatches('editor.insertSnippet', event)) {
      return
    }
    // Consume repeats so Monaco's copy of the keybinding cannot reopen the picker.
    if (event.repeat) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    // Leave the chord to other bindings where nothing can be inserted.
    if (openMonacoSnippetPicker(editorInstance, isReadOnly)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  const target = editorInstance.getContainerDomNode()
  target.addEventListener('keydown', handleKeyDown, true)

  let action = addInsertSnippetAction(editorInstance, isReadOnly)
  // Monaco actions cannot change keybindings, so a remap re-registers the action.
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (state.keybindings !== previous.keybindings) {
      action.dispose()
      action = addInsertSnippetAction(editorInstance, isReadOnly)
    }
  })

  return () => {
    target.removeEventListener('keydown', handleKeyDown, true)
    unsubscribe()
    action.dispose()
  }
}
