const EXCLUDE_PATTERN_UPDATE_REQUIRED_MESSAGE =
  'Excluding files from name search requires a newer paired Orca host. Update the remote host and reconnect.'

/**
 * Throws when the host is too old to honour `excludePattern`. Why: an older host strips the unknown
 * field and would list excluded files without notice.
 */
export function assertHostHonoursExcludePattern(
  excludePattern: string | undefined,
  quickOpenSearchVersion: number | undefined
): void {
  if (excludePattern && (quickOpenSearchVersion ?? 0) < 4) {
    throw new Error(EXCLUDE_PATTERN_UPDATE_REQUIRED_MESSAGE)
  }
}
