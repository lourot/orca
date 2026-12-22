import type React from 'react'
import { useState } from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { useOptionalShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { normalizeEditorSnippetFilePaths } from '@/lib/editor/snippets/load-editor-snippets'
import { Textarea } from '../../ui/textarea'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsRow } from '../form-controls/SettingsFormControls'

type EditorSnippetFilesSettingProps = {
  settings: Pick<GlobalSettings, 'editorSnippetFiles'>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function EditorSnippetFilesSetting({
  settings,
  updateSettings
}: EditorSnippetFilesSettingProps): React.JSX.Element {
  const t = useTranslate()
  const shortcut = useOptionalShortcutLabel('editor.insertSnippet')
  const saved = normalizeEditorSnippetFilePaths(settings.editorSnippetFiles).join('\n')
  const [draft, setDraft] = useState(saved)
  const title = t('settings.editor.snippetFiles.title', 'Snippet files')
  const description = shortcut
    ? t(
        'settings.editor.snippetFiles.description',
        'VS Code snippet files (.code-snippets or <language>.json) on this computer, one absolute path per line. Press {{shortcut}} in an editor to insert one.',
        { shortcut }
      )
    : t(
        'settings.editor.snippetFiles.descriptionUnbound',
        'VS Code snippet files (.code-snippets or <language>.json) on this computer, one absolute path per line. Bind Insert Snippet in Shortcuts to insert one.'
      )

  const commit = (): void => {
    const next = normalizeEditorSnippetFilePaths(draft.split(/\r?\n/))
    setDraft(next.join('\n'))
    if (next.join('\n') !== saved) {
      updateSettings({ editorSnippetFiles: next })
    }
  }

  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={['snippet', 'snippets', 'template', 'code-snippets', 'vscode', 'insert']}
      className="max-w-none"
    >
      <SettingsRow label={title} description={description} alignTop control={null} />
      <Textarea
        value={draft}
        rows={Math.min(Math.max(draft.split('\n').length, 2), 6)}
        spellCheck={false}
        placeholder={t(
          'settings.editor.snippetFiles.placeholder',
          '/Users/alice/notes/.vscode/notes.code-snippets'
        )}
        aria-label={title}
        variant="code"
        className="mb-3"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
      />
    </SearchableSetting>
  )
}
