import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { DiffComment, GeneralNote } from '../../../../shared/file-review/diff-comment-types'
import { DiffNotesSendMenu } from './diff/review/DiffNotesSendMenu'
import type { NotesSendMenuScope } from './review-note-delivery/NotesSendMenu'

const captured = vi.hoisted(() => ({ scopes: [] as unknown[] }))
vi.mock('./review-note-delivery/NotesSendMenu', () => ({
  NotesSendMenu: (props: { scopes: unknown[] }) => {
    captured.scopes = props.scopes
    return null
  }
}))

vi.mock('@/i18n/use-ui-language-revision', () => ({ useUiLanguageRevision: () => 0 }))
vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, fallback: string) => fallback
}))
vi.mock('@/store/retained-views/app-state-view', () => ({
  useAppStateValue: (selector: (state: { diffNotesSendMenuOpenRequest: null }) => unknown) =>
    selector({ diffNotesSendMenuOpenRequest: null })
}))

vi.mock('@/store', () => ({
  useAppStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      clearDeliveredDiffComments: vi.fn(),
      diffNotesSendMenuOpenRequest: null,
      consumeDiffNotesSendMenuOpenRequest: vi.fn()
    })
}))

const fileNote: DiffComment = {
  id: 'c-1',
  worktreeId: 'wt-1',
  filePath: 'src/a.ts',
  lineNumber: 1,
  body: 'rename',
  createdAt: 1,
  side: 'modified'
}
const general: GeneralNote = { id: 'g-1', worktreeId: 'wt-1', body: 'bump sdk', createdAt: 1 }

function allScopeNoteIds(props: Partial<Parameters<typeof DiffNotesSendMenu>[0]>): string[] {
  renderToStaticMarkup(
    <DiffNotesSendMenu
      owner={null}
      worktreeId="wt-1"
      groupId="wt-1"
      comments={[fileNote]}
      {...props}
    />
  )
  const scopes = captured.scopes as NotesSendMenuScope<{ id: string }>[]
  return scopes.find((scope) => scope.id === 'all')?.notes.map((note) => note.id) ?? []
}

describe('DiffNotesSendMenu', () => {
  // Why: delivery deletes what it sends, so a surface that never lists general notes must not send them.
  it('sends general notes only from a surface that passes them in', () => {
    expect([allScopeNoteIds({}), allScopeNoteIds({ generalNotes: [general] })]).toEqual([
      ['c-1'],
      ['g-1', 'c-1']
    ])
  })
})
