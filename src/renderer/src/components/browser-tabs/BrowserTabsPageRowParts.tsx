import { ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { RepoBadgeMark } from '@/components/repo/RepoBadgeLabel'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/class-names'
import type { Repo } from '../../../../shared/repository/repo-types'
import { normalizeWorkspaceColorTag } from '../../../../shared/workspace-color-tag'
import { resolveRepoHeaderColor } from '../sidebar/worktree-list/rows/project-header-color'
import type { LocalFileLocation } from './browser-tabs-page-rows'

/** A list row's main button; `data-current` marks the persistent current row, per the style guide. */
export const ROW_CLASS =
  'relative flex min-w-0 flex-1 items-start gap-3 rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[current=true]:bg-accent dark:hover:bg-accent/50'

/** Mirrors the workspace card's color mark without changing row states. */
export function WorkspaceColorStrip({
  colorTag
}: {
  colorTag?: string | null
}): React.JSX.Element | null {
  const color = normalizeWorkspaceColorTag(colorTag)
  return color ? (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-1 left-0 w-[3px] rounded-full',
          color === '#ffffff' && 'border border-border'
        )}
        style={{ backgroundColor: color }}
      />
      <span className="sr-only">
        {translate(
          'auto.components.sidebar.worktree-card-surface.colorTag',
          'Group color {{value0}}',
          {
            value0: color
          }
        )}
      </span>
    </>
  ) : null
}

export function SectionHeading({
  label,
  count
}: {
  label: string
  count: number
}): React.JSX.Element {
  return (
    <h2 className="flex items-baseline gap-1.5 px-2 pt-6 pb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
      {label}
      <span className="font-normal tabular-nums">{count}</span>
    </h2>
  )
}

export function EmptyNote({ children }: { children: string }): React.JSX.Element {
  return <p className="px-2 py-2 text-xs text-muted-foreground">{children}</p>
}

/** Title over a quieter detail line. */
export function RowText({
  title,
  detail
}: {
  title: React.ReactNode
  detail?: React.ReactNode
}): React.JSX.Element {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="truncate text-[13px] leading-5 text-foreground">{title}</span>
      {detail ? (
        <span className="truncate text-xs leading-4 text-muted-foreground">{detail}</span>
      ) : null}
    </span>
  )
}

/** A project name in its sidebar color: the badge square, and the text tinted toward it. */
export function RepoName({
  repo
}: {
  repo: Pick<Repo, 'displayName' | 'badgeColor'>
}): React.JSX.Element {
  const color = resolveRepoHeaderColor(repo.badgeColor)
  return (
    <span
      className="inline-flex min-w-0 shrink items-center gap-1.5"
      style={{ color: `color-mix(in srgb, ${color} 70%, var(--foreground))` }}
    >
      <RepoBadgeMark color={color} className="rounded-[2px]" />
      <span className="truncate">{repo.displayName}</span>
    </span>
  )
}

/**
 * Project, workspace and path (or a web page's URL), each in its own hue; the path alone outside
 * any workspace.
 */
export function FileLocation({
  location,
  url = false
}: {
  location: LocalFileLocation
  /** `location.path` holds a web URL, not a filesystem path. */
  url?: boolean
}): React.JSX.Element {
  return (
    <span className="flex min-w-0 items-center gap-2 text-xs leading-4">
      {location.workspace?.repo ? <RepoName repo={location.workspace.repo} /> : null}
      {location.workspace ? (
        <span className="max-w-[40%] shrink-0 truncate font-medium text-browsers-workspace">
          {location.workspace.name}
        </span>
      ) : null}
      <span
        className={cn(
          'min-w-0 truncate',
          url ? 'text-browsers-url' : 'font-mono text-browsers-path'
        )}
      >
        {location.path}
      </span>
    </span>
  )
}

/** Holds the width of a fold chevron (left) or a row action (right) so every row lines up. */
export function RowSlot(): React.JSX.Element {
  return <span aria-hidden="true" className="size-6 shrink-0" />
}

/** A list of multi-line rows, a hairline between items so each one's extent is clear. */
export const ROW_LIST_CLASS = 'divide-y divide-border [&>li]:py-0.5'

/** Quiet trailing text, shared by visit times and the "Open" marker. */
export const TRAILING_TEXT_CLASS = 'mt-0.5 shrink-0 text-xs text-muted-foreground tabular-nums'

export function RowActionButton({
  label,
  onClick
}: {
  label: string
  onClick: () => void
}): React.JSX.Element {
  return (
    // Shown on row hover or keyboard focus, like the history dialog's remove button.
    <span className="shrink-0 text-muted-foreground opacity-0 group-hover/row:opacity-100 has-[:focus-visible]:opacity-100">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-xs" aria-label={label} onClick={onClick}>
            <X />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
    </span>
  )
}

/**
 * Several same-titled rows as one: clicking it opens the most recent, the chevron lists the others
 * below it.
 */
export function TitleFoldRow({
  icon,
  title,
  detail,
  moreCount,
  current = false,
  colorTag,
  trailing,
  onOpen,
  children
}: {
  icon: React.ReactNode
  title: string
  detail: React.ReactNode
  /** The rows the fold hides: all but the most recent, which the fold row itself shows. */
  moreCount: number
  current?: boolean
  colorTag?: string | null
  trailing?: React.ReactNode
  onOpen: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const toggleLabel = translate(
    'auto.components.browser-tabs.BrowserTabsPage.showMore',
    'Show {{count}} more',
    { count: moreCount }
  )
  return (
    <li>
      <Collapsible>
        <div className="flex items-center gap-1">
          {/* Left of the row, far from the close and remove buttons on the right. */}
          <span className="shrink-0 text-muted-foreground">
            <Tooltip>
              <TooltipTrigger asChild>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="icon-xs" aria-label={toggleLabel}>
                    <ChevronRight className="transition-transform in-data-[state=open]:rotate-90 motion-reduce:transition-none" />
                  </Button>
                </CollapsibleTrigger>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={4}>
                {toggleLabel}
              </TooltipContent>
            </Tooltip>
          </span>
          <button
            type="button"
            className={ROW_CLASS}
            data-current={current || undefined}
            aria-current={current ? 'true' : undefined}
            onClick={onOpen}
          >
            <WorkspaceColorStrip colorTag={colorTag} />
            {icon}
            <RowText title={title} detail={detail} />
            {trailing}
          </button>
          <RowSlot />
        </div>
        <CollapsibleContent>
          {/* Folded rows line up with the title text above them. */}
          <ul className="ml-14">{children}</ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}
