import {
  compareWorktreeTags,
  normalizeWorktreeTag,
  normalizeWorktreeTags,
  worktreeTagKey
} from '../worktree/worktree-tags'

/**
 * The Workspace options tag filter, persisted as one ordered list of entries: `+label` shows only
 * workspaces carrying a shown label, `-label` hides workspaces carrying it. Absent labels are neutral.
 * The empty label stands for "No tag": a workspace without any manual tag.
 */
export type WorkspaceTagFilterState = 'show' | 'hide'

/** The label a filter entry uses for workspaces without manual tags; never a valid tag. */
export const NO_TAG_FILTER_LABEL = ''

const SHOW_PREFIX = '+'
const HIDE_PREFIX = '-'

type ParsedWorkspaceTagFilter = { shown: ReadonlySet<string>; hidden: ReadonlySet<string> }

function parseEntry(entry: string): { state: WorkspaceTagFilterState; label: string } | null {
  const state = entry.startsWith(SHOW_PREFIX)
    ? 'show'
    : entry.startsWith(HIDE_PREFIX)
      ? 'hide'
      : null
  return state ? { state, label: entry.slice(1) } : null
}

function parseWorkspaceTagFilter(entries: readonly string[]): ParsedWorkspaceTagFilter {
  const shown = new Set<string>()
  const hidden = new Set<string>()
  for (const entry of entries) {
    const parsed = parseEntry(entry)
    if (parsed) {
      ;(parsed.state === 'show' ? shown : hidden).add(worktreeTagKey(parsed.label))
    }
  }
  return { shown, hidden }
}

/** Every label a filter entry names, in entry order, with its state. */
export function listWorkspaceTagFilterEntries(
  entries: readonly string[]
): { label: string; state: WorkspaceTagFilterState }[] {
  return entries.flatMap((entry) => {
    const parsed = parseEntry(entry)
    return parsed ? [parsed] : []
  })
}

/** A label's state in the filter, or null when it is neutral; labels match case-insensitively. */
export function getWorkspaceTagFilterState(
  entries: readonly string[],
  label: string
): WorkspaceTagFilterState | null {
  const key = worktreeTagKey(label)
  const match = listWorkspaceTagFilterEntries(entries).find(
    (entry) => worktreeTagKey(entry.label) === key
  )
  return match?.state ?? null
}

/** Sets one label's state, replacing any entry for it; null makes it neutral. */
export function setWorkspaceTagFilterState(
  entries: readonly string[],
  label: string,
  state: WorkspaceTagFilterState | null
): string[] {
  const key = worktreeTagKey(label)
  const others = entries.filter((entry) => {
    const parsed = parseEntry(entry)
    return !parsed || worktreeTagKey(parsed.label) !== key
  })
  if (state === null) {
    return others
  }
  return [...others, `${state === 'show' ? SHOW_PREFIX : HIDE_PREFIX}${label}`]
}

const NEXT_STATE: Record<'neutral' | WorkspaceTagFilterState, WorkspaceTagFilterState | null> = {
  neutral: 'show',
  show: 'hide',
  hide: null
}

/** One click on a filter row: neutral, then show, then hide, then neutral again. */
export function cycleWorkspaceTagFilterState(entries: readonly string[], label: string): string[] {
  const current = getWorkspaceTagFilterState(entries, label) ?? 'neutral'
  return setWorkspaceTagFilterState(entries, label, NEXT_STATE[current])
}

/**
 * The project folder's parent directory name: `acme` for `/home/alice/acme/orca`, the part a
 * parent-qualified project header (`acme/orca`) shows before the slash. Null without a parent.
 */
export function deriveWorkspaceFolderLabel(projectPath: string | null | undefined): string | null {
  if (!projectPath) {
    return null
  }
  const segments = projectPath.replace(/\\/g, '/').split('/').filter(Boolean)
  if (segments.length < 2) {
    return null
  }
  const label = segments.at(-2) ?? ''
  // Why: a Windows drive root (`C:`) is not a folder name anyone would filter by.
  return /^[A-Za-z]:$/.test(label) ? null : label
}

/** Manual tags and derived folder labels of a workspace and its lineage ancestors. */
export type WorkspaceTagFacts = { tags: readonly string[]; derivedLabels: readonly string[] }

/**
 * The labels a workspace answers to in the filter: its manual tags, its derived folder labels, and
 * the No tag label when it has no manual tag (a derived label alone still reads as untagged).
 */
export function getWorkspaceFilterLabels(facts: WorkspaceTagFacts): string[] {
  // Why not normalizeWorktreeTags: its 32-tag cap could drop an inherited label.
  const manual = facts.tags.map(normalizeWorktreeTag).filter(Boolean)
  return [...manual, ...facts.derivedLabels, ...(manual.length === 0 ? [NO_TAG_FILTER_LABEL] : [])]
}

/** Builds the per-row test once per filter pass; null when the filter is empty. */
export function buildWorkspaceTagFilterPredicate(
  entries: readonly string[]
): ((labels: readonly string[]) => boolean) | null {
  if (entries.length === 0) {
    return null
  }
  const { shown, hidden } = parseWorkspaceTagFilter(entries)
  return (labels) => {
    const keys = labels.map(worktreeTagKey)
    if (keys.some((key) => hidden.has(key))) {
      return false
    }
    return shown.size === 0 || keys.some((key) => shown.has(key))
  }
}

/** The smallest filter change that shows a workspace with these labels again. */
export function revealWorkspaceTagFilter(
  entries: readonly string[],
  labels: readonly string[]
): string[] {
  const keys = new Set(labels.map(worktreeTagKey))
  let next = entries.filter((entry) => {
    const parsed = parseEntry(entry)
    return !parsed || parsed.state !== 'hide' || !keys.has(worktreeTagKey(parsed.label))
  })
  const { shown } = parseWorkspaceTagFilter(next)
  const firstLabel = labels[0]
  if (shown.size > 0 && ![...keys].some((key) => shown.has(key)) && firstLabel !== undefined) {
    next = setWorkspaceTagFilterState(next, firstLabel, 'show')
  }
  return next
}

export type WorkspaceTagFilterLabel = {
  label: string
  /** Some workspace carries it as a manual tag. */
  manual: boolean
  /** Some project folder sits in a directory of this name. */
  derived: boolean
}

/**
 * The labels the filter lists after No tag: manual tags and derived folder labels, merged
 * case-insensitively and sorted, plus any label still set in the filter so it stays reachable.
 */
export function collectWorkspaceTagFilterLabels(args: {
  tagLists: readonly (readonly string[] | undefined)[]
  projectPaths: readonly string[]
  entries: readonly string[]
}): WorkspaceTagFilterLabel[] {
  const byKey = new Map<string, WorkspaceTagFilterLabel>()
  const add = (label: string, kind: 'manual' | 'derived' | 'entry'): void => {
    const key = worktreeTagKey(label)
    if (!key) {
      return
    }
    const existing = byKey.get(key) ?? { label, manual: false, derived: false }
    if (kind === 'manual') {
      existing.manual = true
    } else if (kind === 'derived') {
      existing.derived = true
    }
    byKey.set(key, existing)
  }
  for (const tags of args.tagLists) {
    for (const tag of normalizeWorktreeTags(tags)) {
      add(tag, 'manual')
    }
  }
  for (const path of args.projectPaths) {
    const derived = deriveWorkspaceFolderLabel(path)
    if (derived) {
      add(derived, 'derived')
    }
  }
  for (const entry of listWorkspaceTagFilterEntries(args.entries)) {
    add(entry.label, 'entry')
  }
  return [...byKey.values()].sort((left, right) => compareWorktreeTags(left.label, right.label))
}
