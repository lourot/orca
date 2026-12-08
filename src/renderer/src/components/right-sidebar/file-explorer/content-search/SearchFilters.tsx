import React from 'react'
import { ImeInput } from '@/lib/text-input/ime/ime-text-field'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { useTranslate } from '@/i18n/use-translate'
import {
  EXPLORER_QUERY_FIELD_CLASS,
  EXPLORER_QUERY_INPUT_CLASS
} from '../panel/explorer-query-field-class'

export type SearchFiltersProps = {
  open: boolean
  regionId?: string
  includePattern: string
  excludePattern: string
  onIncludeChange: (value: string) => void
  onExcludeChange: (value: string) => void
  includeInputRef?: React.RefObject<HTMLInputElement | null>
  excludeInputRef?: React.RefObject<HTMLInputElement | null>
  /** False in Names mode, where only the exclude pattern applies. */
  showInclude?: boolean
}

/** Include/exclude inputs in the query field's shell; the query field owns the toggle that opens them. */
export function SearchFilters({
  open,
  regionId,
  includePattern,
  excludePattern,
  onIncludeChange,
  onExcludeChange,
  includeInputRef,
  excludeInputRef,
  showInclude = true
}: SearchFiltersProps): React.JSX.Element {
  const t = useTranslate()
  const activeCount =
    Number(showInclude && Boolean(includePattern.trim())) + Number(Boolean(excludePattern.trim()))

  return (
    <Collapsible
      defaultOpen={activeCount > 0}
      className="relative min-h-6"
      data-ignore-file-explorer-keys="true"
    >
      <div className="absolute right-0 top-0 z-10 flex h-6 items-center gap-1">
        {activeCount > 0 && (
          <span className="text-2xs tabular-nums text-muted-foreground">
            {t('fileSearch.filters.active', '{{count}} active', { count: activeCount })}
          </span>
        )}
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {t('fileSearch.filters.active', '{{count}} active', { count: activeCount })}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('fileSearch.filters.toggle', 'Toggle search details')}
              >
                <Ellipsis />
              </Button>
            </CollapsibleTrigger>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {t('fileSearch.filters.toggle', 'Toggle search details')}
          </TooltipContent>
        </Tooltip>
      </div>
      <CollapsibleContent animation="height">
        <div className="space-y-2 pb-2 pt-1">
          {showInclude && (
            <label className="flex flex-col gap-1">
              <span className="pr-20 text-2xs text-muted-foreground">
                {t('auto.components.right.sidebar.SearchFilters.a69ee1bd0e', 'files to include')}
              </span>
              <Input
                ref={includeInputRef}
                type="text"
                data-file-search-input="true"
                density="compact"
                placeholder={t(
                  'auto.components.right.sidebar.SearchFilters.8a77efcbd1',
                  'e.g. *.ts, src/**'
                )}
                value={includePattern}
                onChange={(e) => onIncludeChange(e.target.value)}
                spellCheck={false}
              />
            </label>
          )}
          <label className="flex flex-col gap-1">
            {/* Why: without the include row above, this label sits beside the absolute toggle. */}
            <span className={`text-2xs text-muted-foreground ${showInclude ? '' : 'pr-20'}`}>
              {t('auto.components.right.sidebar.SearchFilters.0a6412a895', 'files to exclude')}
            </span>
            <div className={EXPLORER_QUERY_FIELD_CLASS}>
              <ImeInput
                ref={excludeInputRef}
                type="text"
                data-file-search-input="true"
                className={EXPLORER_QUERY_INPUT_CLASS}
                placeholder={t(
                  'auto.components.right.sidebar.SearchFilters.01e4671ccf',
                  'e.g. *.min.js, dist/**'
                )}
                value={excludePattern}
                onChange={(e) => onExcludeChange(e.target.value)}
                spellCheck={false}
              />
            </div>
          </label>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
