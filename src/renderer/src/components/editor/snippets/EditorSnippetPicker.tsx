import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { TriangleAlert } from 'lucide-react'
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { FooterKey } from '@/components/worktree-jump/rows/worktree-jump-palette-row-content'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import {
  editorSnippetAppliesTo,
  filterEditorSnippets,
  type EditorSnippet
} from '@/lib/editor/snippets/editor-snippet-file'
import {
  subscribeEditorSnippetPicker,
  type EditorSnippetPickerRequest
} from '@/lib/editor/snippets/editor-snippet-picker-request'
import {
  loadEditorSnippets,
  type EditorSnippetFileProblem,
  type LoadedEditorSnippets
} from '@/lib/editor/snippets/load-editor-snippets'

function fileName(path: string): string {
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
}

function problemText(problem: EditorSnippetFileProblem, t: Translate): string {
  switch (problem.kind) {
    case 'not-text':
      return t('editor.snippets.problemNotText', 'Not a text file')
    case 'skipped-entries':
      return t('editor.snippets.problemSkipped', 'Skipped {{count}} entries without a body', {
        count: problem.count
      })
    case 'invalid':
      return problem.error.kind === 'not-object'
        ? t('editor.snippets.problemNotObject', 'Invalid snippet file: expected a JSON object')
        : t('editor.snippets.problemSyntax', 'Invalid JSON ({{code}}) at character {{offset}}', {
            code: problem.error.code,
            offset: problem.error.offset
          })
    case 'read-failed':
      return t('editor.snippets.problemUnreadable', 'Could not read: {{detail}}', {
        detail: problem.detail
      })
  }
}

/** App-wide picker behind Insert Snippet; the requesting editor inserts after focus returns. */
export function EditorSnippetPicker(): JSX.Element {
  const t = useTranslate()
  const [request, setRequest] = useState<EditorSnippetPickerRequest | null>(null)
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState<LoadedEditorSnippets | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const requestRef = useRef<EditorSnippetPickerRequest | null>(null)
  const pickedRef = useRef<EditorSnippet | null>(null)
  const configuredFileCount = useAppStore((s) => s.settings?.editorSnippetFiles?.length ?? 0)

  useEffect(() => {
    let generation = 0
    const unsubscribe = subscribeEditorSnippetPicker((next) => {
      requestRef.current?.resolve(null)
      generation += 1
      const current = generation
      requestRef.current = next
      pickedRef.current = null
      setRequest(next)
      setLoaded(null)
      setQuery('')
      setOpen(true)
      void loadEditorSnippets(useAppStore.getState().settings?.editorSnippetFiles).then(
        (result) => {
          if (current === generation) {
            setLoaded(result)
          }
        }
      )
    })
    return () => {
      unsubscribe()
      requestRef.current?.resolve(null)
      requestRef.current = null
    }
  }, [])

  const applicable = useMemo(
    () =>
      request && loaded
        ? loaded.snippets.filter((snippet) => editorSnippetAppliesTo(snippet, request.languageId))
        : [],
    [loaded, request]
  )
  const visible = useMemo(() => filterEditorSnippets(applicable, query), [applicable, query])
  const selected = visible.find((snippet) => snippet.id === selectedId) ?? visible[0]

  const pick = (snippet: EditorSnippet): void => {
    pickedRef.current = snippet
    setOpen(false)
  }

  const emptyText = !loaded
    ? t('editor.snippets.loading', 'Loading snippets…')
    : configuredFileCount === 0
      ? t(
          'editor.snippets.noFiles',
          'No snippet files configured. Add one in Settings > General > Editor > Snippet files.'
        )
      : applicable.length === 0
        ? t('editor.snippets.noneForLanguage', 'No snippets for {{language}}.', {
            language: request?.languageId ?? ''
          })
        : t('editor.snippets.noMatches', 'No matching snippets.')

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title={t('editor.snippets.title', 'Insert Snippet')}
      description={t('editor.snippets.description', 'Search snippets by name or prefix.')}
      shouldFilter={false}
      contentClassName="w-[560px] overflow-hidden"
      onCloseAutoFocus={(event) => {
        // Why: the requesting editor restores its own focus and selection before inserting.
        event.preventDefault()
        const current = requestRef.current
        requestRef.current = null
        setRequest(null)
        current?.resolve(pickedRef.current)
      }}
      commandProps={{
        loop: true,
        value: selected?.id ?? '',
        onValueChange: setSelectedId
      }}
    >
      <CommandInput
        placeholder={t('editor.snippets.search', 'Search snippets…')}
        value={query}
        onValueChange={(next) => {
          setQuery(next)
          setSelectedId(filterEditorSnippets(applicable, next)[0]?.id ?? '')
        }}
        className="h-11 min-w-0 flex-1"
      />
      <CommandList className="max-h-[min(360px,calc(100vh-18rem))]">
        <CommandEmpty>{emptyText}</CommandEmpty>
        {visible.map((snippet) => (
          <CommandItem
            key={snippet.id}
            value={snippet.id}
            onSelect={() => pick(snippet)}
            className="cursor-pointer"
          >
            <span className="flex min-w-0 flex-1 items-baseline gap-2">
              <span className="min-w-0 truncate text-[13px] font-medium text-foreground">
                {snippet.name}
              </span>
              {snippet.prefixes.length > 0 ? (
                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                  {snippet.prefixes.join(', ')}
                </span>
              ) : null}
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {snippet.description}
              </span>
              <span className="shrink-0 text-2xs text-muted-foreground" title={snippet.sourcePath}>
                {fileName(snippet.sourcePath)}
              </span>
            </span>
          </CommandItem>
        ))}
      </CommandList>
      {selected ? (
        <pre
          aria-label={t('editor.snippets.preview', 'Snippet preview')}
          className="scrollbar-sleek max-h-36 overflow-auto border-t border-border/60 bg-muted/20 px-3.5 py-2 font-mono text-xs whitespace-pre-wrap text-muted-foreground"
        >
          {selected.body}
        </pre>
      ) : null}
      {loaded?.problems.map((problem) => (
        <div
          key={`${problem.path}:${problem.kind}`}
          className="flex items-center gap-2 border-t border-border/60 px-3.5 py-1.5 text-xs text-muted-foreground"
          title={problem.path}
        >
          <TriangleAlert className="size-3.5 shrink-0 text-status-warning" aria-hidden="true" />
          <span className="shrink-0 font-medium">{fileName(problem.path)}</span>
          <span className="min-w-0 truncate">{problemText(problem, t)}</span>
        </div>
      ))}
      <div className="flex items-center justify-end gap-2 border-t border-border/60 px-3.5 py-2 text-2xs text-muted-foreground">
        <FooterKey>{t('editor.snippets.enterKey', 'Enter')}</FooterKey>
        <span>{t('editor.snippets.insert', 'Insert')}</span>
        <FooterKey>{t('editor.snippets.escKey', 'Esc')}</FooterKey>
        <span>{t('editor.snippets.close', 'Close')}</span>
      </div>
    </CommandDialog>
  )
}
