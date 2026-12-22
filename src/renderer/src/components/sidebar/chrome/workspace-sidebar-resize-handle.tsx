import type React from 'react'
import { clampSidebarResizeWidth } from '@/hooks/useSidebarResize'
import { translate } from '@/i18n/i18n'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { cn } from '@/lib/class-names'
import { LEFT_SIDEBAR_MIN_WIDTH, LEFT_SIDEBAR_MAX_WIDTH } from '../left-sidebar-width'

const SIDEBAR_RESIZE_KEYBOARD_STEP = 16

/**
 * The workspace sidebar's divider, in its own strip inside the saved width so it never overlaps the
 * list's scrollbar or the terminal. Pointer and keyboard resizing share the same limits.
 */
export function WorkspaceSidebarResizeHandle({
  regionId,
  width,
  setWidth,
  isResizing,
  onResizeStart
}: {
  regionId: string
  width: number
  setWidth: (width: number) => void
  isResizing: boolean
  onResizeStart: (event: React.MouseEvent) => void
}): React.JSX.Element {
  useUiLanguageRevision()
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (!isResizing) {
      const step =
        event.key === 'ArrowLeft' ? -SIDEBAR_RESIZE_KEYBOARD_STEP : SIDEBAR_RESIZE_KEYBOARD_STEP
      setWidth(
        clampSidebarResizeWidth(width + step, LEFT_SIDEBAR_MIN_WIDTH, LEFT_SIDEBAR_MAX_WIDTH)
      )
    }
  }
  return (
    <div
      data-sidebar-resize-handle=""
      role="separator"
      aria-label={translate('sidebar.resizeWorkspaceSidebar', 'Resize workspace sidebar')}
      aria-orientation="vertical"
      aria-controls={regionId}
      aria-valuemin={LEFT_SIDEBAR_MIN_WIDTH}
      aria-valuemax={LEFT_SIDEBAR_MAX_WIDTH}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      className={cn(
        'group absolute inset-y-0 right-0 z-10 w-1 cursor-col-resize outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring',
        isResizing && 'bg-ring/10'
      )}
      onMouseDown={(event) => {
        if (event.button === 0) {
          onResizeStart(event)
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        className={cn(
          'pointer-events-none absolute inset-y-0 right-0 w-px transition-colors',
          isResizing ? 'bg-ring' : 'bg-transparent group-hover:bg-ring/50'
        )}
      />
    </div>
  )
}
