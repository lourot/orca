import { useEffect, useRef, type RefObject } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { GrabIntent } from '../../../../../shared/browser/element-grab/browser-grab-types'

const grabIdleTimeoutMessage = (intent: GrabIntent): string =>
  intent === 'annotate'
    ? translate(
        'auto.components.browser.pane.annotate.use.browser.page.grab.annotations.annotateIdleTimeout',
        'Annotate turned off after 2 minutes without a pick'
      )
    : translate(
        'auto.components.browser.pane.annotate.use.browser.page.grab.annotations.grabIdleTimeout',
        'Grab turned off after 2 minutes without a pick'
      )

/** Says so when main ends a pick left idle; without it the next click silently does nothing. */
export function useGrabIdleTimeoutNotice(
  idleTimeoutCount: number,
  isActive: boolean,
  grabIntentRef: RefObject<GrabIntent>
): void {
  const seenIdleTimeoutCountRef = useRef(idleTimeoutCount)
  useEffect(() => {
    if (idleTimeoutCount === seenIdleTimeoutCountRef.current) {
      return
    }
    seenIdleTimeoutCountRef.current = idleTimeoutCount
    if (isActive) {
      toast.info(grabIdleTimeoutMessage(grabIntentRef.current))
    }
  }, [grabIntentRef, idleTimeoutCount, isActive])
}
