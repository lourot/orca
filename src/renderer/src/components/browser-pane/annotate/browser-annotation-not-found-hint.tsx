import { LocateOff } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { BrowserPageAnnotation } from '../../../../../shared/browser/element-grab/browser-grab-types'

/** Marks a note whose element was not found again in the current document. */
export function BrowserAnnotationNotFoundHint(): React.JSX.Element {
  return (
    <span
      className="flex items-center gap-0.5"
      title={translate(
        'auto.components.browserPane.annotate.notFoundOnPage',
        'Element not found on this page; the note still sends'
      )}
    >
      <LocateOff className="size-3" />
      {translate('auto.components.browserPane.annotate.notFound', 'not found')}
    </span>
  )
}

/** The tray's detached-notes row, shown only while closed pages left unsent notes. */
export function DetachedNotesRow({ notes }: { notes: React.ReactNode }): React.JSX.Element | null {
  return notes ? <div className="border-t border-border px-3 py-1.5">{notes}</div> : null
}

/** A note's tray title: its selected text, quoted, else the element's name. */
export function browserAnnotationTitle(target: BrowserPageAnnotation['payload']['target']): string {
  return target.selectedText
    ? `"${target.selectedText}"`
    : target.accessibility.accessibleName || target.textSnippet || target.tagName
}

/** The not-found mark, only for a note `shown` flags. */
export function NotFoundHint({ shown }: { shown: boolean | undefined }): React.JSX.Element | null {
  return shown ? <BrowserAnnotationNotFoundHint /> : null
}
