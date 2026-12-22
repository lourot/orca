import type React from 'react'

/** Worktree and repository of one cross-worktree result group. */
export function CrossWorktreeGroupHeading({
  label,
  detail
}: {
  label: string
  detail: string
}): React.JSX.Element {
  return (
    <div
      role="presentation"
      className="mt-1 flex h-6 select-none items-center gap-1.5 border-t border-border px-2 text-2xs font-medium"
    >
      <span className="min-w-0 truncate text-foreground" title={label}>
        {label}
      </span>
      <span className="min-w-0 truncate text-muted-foreground" title={detail}>
        {detail}
      </span>
    </div>
  )
}
