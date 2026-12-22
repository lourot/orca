import { describe, expect, it } from 'vitest'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { FileContent } from './loading/editor-panel-content-types'
import { getEditorPanelRenderModel } from './panel/editor-panel-render-model'

function markdownFile(overrides: Partial<OpenFile> = {}): OpenFile {
  return {
    id: '/repo/README.md',
    filePath: '/repo/README.md',
    relativePath: 'README.md',
    worktreeId: 'wt-1',
    language: 'markdown',
    mode: 'edit',
    isDirty: false,
    ...overrides
  }
}

function htmlFile(overrides: Partial<OpenFile> = {}): OpenFile {
  return {
    id: '/repo/mock.html',
    filePath: '/repo/mock.html',
    relativePath: 'mock.html',
    worktreeId: 'wt-1',
    language: 'html',
    mode: 'edit',
    isDirty: false,
    ...overrides
  }
}

function renderModel(args: {
  activeFile?: OpenFile
  markdownViewMode?: Record<string, 'source' | 'rich' | 'preview'>
}) {
  const fileContents: Record<string, FileContent> = {
    '/repo/README.md': { content: '# Hello', isBinary: false }
  }
  return getEditorPanelRenderModel({
    activeFile: args.activeFile ?? markdownFile(),
    fileContents,
    editorDrafts: {},
    gitStatusEntries: undefined,
    gitBranchEntries: undefined,
    markdownViewMode: args.markdownViewMode ?? {},
    markdownRichModeSizeOverridden: false,
    isChangesMode: false,
    canOpenWorkspaceFileBrowser: true
  })
}

describe('getEditorPanelRenderModel', () => {
  it('enables export for markdown edit tabs switched to the rich view', () => {
    expect(
      renderModel({ markdownViewMode: { '/repo/README.md': 'rich' } }).canExportMarkdownToPdf
    ).toBe(true)
  })

  it('disables export for markdown edit tabs left on the source default', () => {
    expect(renderModel({}).canExportMarkdownToPdf).toBe(false)
  })

  // Why: the send pill used to be diff-only, so notes left in a plain editor
  // could only be sent one at a time from their own card.
  it('offers the batch send pill on plain editor tabs and single diffs, not combined ones', () => {
    const cases: [OpenFile, boolean][] = [
      [markdownFile({ mode: 'edit' }), true],
      [htmlFile({ mode: 'edit' }), true],
      [markdownFile({ mode: 'diff', diffSource: 'branch' }), true],
      [markdownFile({ mode: 'diff', diffSource: 'combined-all' }), false],
      [markdownFile({ mode: 'markdown-preview' }), false],
      [markdownFile({ mode: 'conflict-review' }), false]
    ]
    expect(cases.map(([activeFile]) => renderModel({ activeFile }).canSendFileNotes)).toEqual(
      cases.map(([, expected]) => expected)
    )
  })
})
