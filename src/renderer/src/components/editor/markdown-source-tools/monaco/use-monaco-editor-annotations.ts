import type { WorkspaceResource } from '@/lib/workspace/ownership/workspace-copy-owner'
import {
  useDiffCommentView,
  useOwnedDiffCommentTarget
} from '../../../diff-comments/use-diff-comment-owner'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction
} from 'react'
import type { editor } from 'monaco-editor'
import type { DiffComment } from '../../../../../../shared/file-review/diff-comment-types'
import { useAppStore } from '@/store/index'
import { isEditorComment } from '@/lib/source-control/review/comments/diff-comment-compat'
import {
  captureReviewNoteExcerpt,
  formatMarkdownReviewNotes,
  type EditorReviewNote
} from '@/lib/editor/markdown/review-notes/markdown-review-notes'
import { useDiffCommentDecorator } from '../../../diff-comments/useDiffCommentDecorator'
import {
  getDiffCommentPopoverLeft,
  getDiffCommentPopoverTop
} from '../../../diff-comments/diff-comment-popover-position'
import {
  getMonacoSelectionAnnotationTarget,
  type MonacoSelectionAnnotationTarget
} from './monaco-selection-annotation'

export type EditorCommentPopoverState = Omit<MonacoSelectionAnnotationTarget, 'selectedText'> & {
  selectedText?: string
}

export type MonacoEditorAnnotations = {
  shouldShowEditorAnnotations: boolean
  shouldShowEditorAnnotationsRef: MutableRefObject<boolean>
  commentPopover: EditorCommentPopoverState | null
  setCommentPopover: Dispatch<SetStateAction<EditorCommentPopoverState | null>>
  commentPopoverRef: MutableRefObject<EditorCommentPopoverState | null>
  selectionAnnotationTarget: MonacoSelectionAnnotationTarget | null
  setSelectionAnnotationTarget: Dispatch<SetStateAction<MonacoSelectionAnnotationTarget | null>>
  handleSubmitEditorComment: (body: string) => Promise<void>
}

export function useMonacoEditorAnnotations(params: {
  mountedEditor: editor.IStandaloneCodeEditor | null
  editorContainerRef: MutableRefObject<HTMLDivElement | null>
  relativePath: string
  content: string
  language: string
  worktreeId: string | undefined
  noteSource: WorkspaceResource
  annotationsEnabled: boolean
}): MonacoEditorAnnotations {
  const t = useTranslate()
  const {
    mountedEditor,
    editorContainerRef,
    relativePath,
    content,
    language,
    worktreeId,
    annotationsEnabled,
    noteSource
  } = params

  const addDiffComment = useAppStore((s) => s.addDiffComment)
  const deleteDiffComment = useAppStore((s) => s.deleteDiffComment)
  const updateDiffComment = useAppStore((s) => s.updateDiffComment)
  const scrollToDiffCommentId = useAppStore((s) => s.scrollToDiffCommentId)
  const setScrollToDiffCommentId = useAppStore((s) => s.setScrollToDiffCommentId)
  const { owner: commentOwner, comments: allDiffComments } = useDiffCommentView(
    worktreeId,
    noteSource
  )

  const editorComments = useMemo(
    () => (allDiffComments ?? []).filter((c) => c.filePath === relativePath && isEditorComment(c)),
    [allDiffComments, relativePath]
  )

  const [commentPopover, setCommentPopover, commentPopoverOwnerRef] =
    useOwnedDiffCommentTarget<EditorCommentPopoverState>(worktreeId, noteSource)
  const [selectionAnnotationTarget, setSelectionAnnotationTarget] =
    useState<MonacoSelectionAnnotationTarget | null>(null)
  // Why: claim drafts synchronously so a same-tick second chord can't remount the composer before React commits state.
  const commentPopoverRef = useRef<EditorCommentPopoverState | null>(null)
  useEffect(() => {
    commentPopoverRef.current = commentPopover
  }, [commentPopover])

  // Why: notes decorate the Monaco model, not rendered markdown, so every text
  // language works. Callers gate out surfaces with no useful text model.
  const shouldShowEditorAnnotations = annotationsEnabled && Boolean(worktreeId && commentOwner)
  // Why: the mount closure installs keydown listeners once, so the shortcut reads current enablement through a ref.
  const shouldShowEditorAnnotationsRef = useRef(shouldShowEditorAnnotations)
  useEffect(() => {
    shouldShowEditorAnnotationsRef.current = shouldShowEditorAnnotations
  }, [shouldShowEditorAnnotations])

  const pendingScrollForThisEditor = useMemo(() => {
    if (!shouldShowEditorAnnotations || !scrollToDiffCommentId) {
      return null
    }
    return editorComments.some((c) => c.id === scrollToDiffCommentId) ? scrollToDiffCommentId : null
  }, [editorComments, scrollToDiffCommentId, shouldShowEditorAnnotations])
  const formatEditorCommentPrompt = useCallback(
    (comment: DiffComment) => formatMarkdownReviewNotes([comment as EditorReviewNote], content),
    [content]
  )

  useDiffCommentDecorator({
    commentOwner,
    editor: shouldShowEditorAnnotations ? mountedEditor : null,
    filePath: relativePath,
    worktreeId: worktreeId ?? '',
    comments: shouldShowEditorAnnotations ? editorComments : [],
    pendingCommentTarget: commentPopover,
    onAddCommentClick: ({ lineNumber, startLine, top }) => {
      setSelectionAnnotationTarget(null)
      setCommentPopover({
        lineNumber,
        startLine,
        top,
        left: mountedEditor
          ? (getDiffCommentPopoverLeft(mountedEditor, editorContainerRef.current) ?? undefined)
          : undefined
      })
    },
    onDeleteComment: (id) => {
      if (worktreeId) {
        void (commentOwner && deleteDiffComment(commentOwner, id))
      }
    },
    onUpdateComment: commentOwner
      ? (id, body) => updateDiffComment(commentOwner, id, body)
      : undefined,
    formatCommentPrompt: formatEditorCommentPrompt,
    pendingScrollCommentId: pendingScrollForThisEditor,
    onPendingScrollConsumed: () => setScrollToDiffCommentId(null)
  })

  // Why the line number alone: match DiffViewer, so popover top updates don't resubscribe.
  const popoverLineNumber = commentPopover?.lineNumber
  useEffect(() => {
    if (!mountedEditor || popoverLineNumber === undefined) {
      return
    }
    const update = (): void => {
      const top = getDiffCommentPopoverTop(mountedEditor, popoverLineNumber, undefined)
      const left = getDiffCommentPopoverLeft(mountedEditor, editorContainerRef.current)
      setCommentPopover((prev) =>
        prev ? { ...prev, top: top ?? prev.top, left: left == null ? prev.left : left } : prev
      )
    }
    const scrollSub = mountedEditor.onDidScrollChange(update)
    const contentSub = mountedEditor.onDidContentSizeChange(update)
    const layoutSub = mountedEditor.onDidLayoutChange(update)
    return () => {
      scrollSub.dispose()
      contentSub.dispose()
      layoutSub.dispose()
    }
  }, [mountedEditor, popoverLineNumber, editorContainerRef, setCommentPopover])

  useEffect(() => {
    if (!mountedEditor || !shouldShowEditorAnnotations || commentPopover) {
      setSelectionAnnotationTarget(null)
      return
    }
    const update = (): void => {
      const left = getDiffCommentPopoverLeft(mountedEditor, editorContainerRef.current)
      setSelectionAnnotationTarget(
        getMonacoSelectionAnnotationTarget(
          mountedEditor,
          mountedEditor.getSelection(),
          left ?? undefined
        )
      )
    }
    update()
    const selectionSub = mountedEditor.onDidChangeCursorSelection(update)
    const scrollSub = mountedEditor.onDidScrollChange(update)
    const layoutSub = mountedEditor.onDidLayoutChange(update)
    return () => {
      selectionSub.dispose()
      scrollSub.dispose()
      layoutSub.dispose()
    }
  }, [commentPopover, editorContainerRef, mountedEditor, shouldShowEditorAnnotations])

  const handleSubmitEditorComment = async (body: string): Promise<void> => {
    if (!commentPopover || !worktreeId) {
      return
    }
    const owner = commentPopoverOwnerRef.current
    if (!owner) {
      return
    }
    const result = await addDiffComment(owner, {
      worktreeId,
      filePath: relativePath,
      // Why: the rendered-markdown surfaces only handle 'markdown', so a .cpp
      // note must not claim to be one.
      source: language === 'markdown' ? 'markdown' : 'file',
      startLine: commentPopover.startLine,
      lineNumber: commentPopover.lineNumber,
      selectedText: commentPopover.selectedText,
      anchorExcerpt: captureReviewNoteExcerpt(content, commentPopover),
      body,
      side: 'modified'
    })
    if (result) {
      setCommentPopover(null)
    } else {
      // The draft stays open for retry.
      toast.error(t('auto.components.editor.diffCommentSaveFailed', 'Failed to save comment'))
    }
  }

  return {
    shouldShowEditorAnnotations,
    shouldShowEditorAnnotationsRef,
    commentPopover,
    setCommentPopover,
    commentPopoverRef,
    selectionAnnotationTarget,
    setSelectionAnnotationTarget,
    handleSubmitEditorComment
  }
}
