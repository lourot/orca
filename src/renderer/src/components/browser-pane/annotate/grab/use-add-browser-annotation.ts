import { useCallback, type RefObject } from 'react'
import { useAppStore } from '@/store/index'
import type {
  BrowserAnnotationIntent,
  BrowserGrabPayload
} from '../../../../../../shared/browser/element-grab/browser-grab-types'
import {
  createBrowserAnnotationId,
  createBrowserAnnotationPayload,
  DEFAULT_BROWSER_ANNOTATION_PRIORITY
} from '../../describe-page/browser-annotation-geometry'
import { annotationAddedGrabToastMessage } from './grab-toast-messages'
import type { useGrabToastState } from './grab-toast-anchor'
import type { usePendingAnnotationDraft } from '../use-pending-annotation-draft'
import type { BrowserPageGrabAnnotationsOptions } from '../../describe-page/browser-page-types'

type AddBrowserAnnotationOptions = {
  browserTabId: string
  toolTargetIdRef: RefObject<string>
  grab: BrowserPageGrabAnnotationsOptions['grab']
  draft: ReturnType<typeof usePendingAnnotationDraft>
  selectedPayloadsRef: RefObject<BrowserGrabPayload[]>
  setSelectedPayloads: (payloads: BrowserGrabPayload[]) => void
  showGrabToast: ReturnType<typeof useGrabToastState>['showGrabToast']
}

/** Saves the selected elements (or the pending draft) as one note, then re-arms the picker. */
export function useAddBrowserAnnotation({
  browserTabId,
  toolTargetIdRef,
  grab,
  draft,
  selectedPayloadsRef,
  setSelectedPayloads,
  showGrabToast
}: AddBrowserAnnotationOptions) {
  const recordFeatureInteraction = useAppStore((s) => s.recordFeatureInteraction)
  const addBrowserPageAnnotation = useAppStore((s) => s.addBrowserPageAnnotation)
  return useCallback(
    async (comment: string, intent: BrowserAnnotationIntent, imagePaths: string[] = []) => {
      const { pendingAnnotationPayloadRef, setPendingAnnotationPayload } = draft
      const selected =
        selectedPayloadsRef.current.length > 0
          ? selectedPayloadsRef.current
          : pendingAnnotationPayloadRef.current
            ? [pendingAnnotationPayloadRef.current]
            : []
      const primary = selected[0]
      if (!primary) {
        return
      }
      // A draft kept across a reload has old geometry; the note is found again by selector.
      const added =
        selected.length > 1
          ? { latest: primary, measured: true }
          : await draft.resolveAdd(primary, toolTargetIdRef.current)
      if (!added) {
        return
      }
      const additionalPayloads = selected.slice(1).map(createBrowserAnnotationPayload)
      addBrowserPageAnnotation(
        {
          id: createBrowserAnnotationId(),
          browserPageId: browserTabId,
          comment,
          intent,
          priority: DEFAULT_BROWSER_ANNOTATION_PRIORITY,
          createdAt: new Date().toISOString(),
          payload: createBrowserAnnotationPayload(added.latest),
          ...(additionalPayloads.length > 0 ? { additionalPayloads } : {}),
          ...(imagePaths.length > 0 ? { imagePaths } : {})
        },
        { measured: added.measured }
      )
      recordFeatureInteraction('browser-annotations')
      pendingAnnotationPayloadRef.current = null
      setPendingAnnotationPayload(null)
      setSelectedPayloads([])
      showGrabToast(
        annotationAddedGrabToastMessage(),
        'success',
        added.measured ? selected.at(-1) : null
      )
      // The reload already ended that pick; re-arming would start one the user did not ask for.
      if (added.measured) {
        grab.rearm()
      }
    },
    [
      addBrowserPageAnnotation,
      browserTabId,
      draft,
      grab,
      recordFeatureInteraction,
      selectedPayloadsRef,
      setSelectedPayloads,
      showGrabToast,
      toolTargetIdRef
    ]
  )
}
