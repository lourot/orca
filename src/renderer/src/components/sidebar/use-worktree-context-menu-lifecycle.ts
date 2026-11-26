import { useEffect, useRef } from 'react'

/** Let a virtualized row release its menu only after its overlays close. */
export function useWorktreeContextMenuLifecycle({
  menuOpen,
  overlayOpen,
  overlayPending,
  onLifecycleComplete
}: {
  menuOpen: boolean
  overlayOpen: boolean
  overlayPending: () => boolean
  onLifecycleComplete?: () => void
}): void {
  const started = useRef(false)
  useEffect(() => {
    if (!onLifecycleComplete) {
      return
    }
    if (menuOpen) {
      started.current = true
    }
    if (!started.current || menuOpen || overlayOpen || overlayPending()) {
      return
    }
    const timer = window.setTimeout(() => {
      if (!overlayPending()) {
        started.current = false
        onLifecycleComplete()
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [menuOpen, overlayOpen, overlayPending, onLifecycleComplete])
}
