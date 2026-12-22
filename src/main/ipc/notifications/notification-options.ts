import type { NotificationDispatchRequest } from '../../../shared/notifications/notification-settings-types'

type NotificationTranslator = (key: string, fallback: string) => string

const englishNotificationCopy: NotificationTranslator = (_key, fallback) => fallback

const NOTIFICATION_LABEL_MAX_LENGTH = 80

export function buildNotificationOptions(
  args: NotificationDispatchRequest,
  translate: NotificationTranslator = englishNotificationCopy
): {
  title: string
  body: string
  silent?: boolean
} {
  if (args.source === 'test') {
    return {
      title: translate('notifications.test.title', 'Orca notifications are on'),
      body: translate('notifications.test.body', 'This is a test notification from Orca.')
    }
  }

  return buildWorkspaceNotificationOptions(args, translate)
}

/** Banners never show agent text, so no Slack mention rewrite is ever needed. */
export function notificationNeedsSlackReplyCheck(_args: NotificationDispatchRequest): boolean {
  return false
}

/** Banner copy is only the project and workspace names: agent text is cut off before it can be read. */
function buildWorkspaceNotificationOptions(
  args: NotificationDispatchRequest,
  translate: NotificationTranslator
): { title: string; body: string } {
  const repoLabel = normalizeNotificationText(args.repoLabel, NOTIFICATION_LABEL_MAX_LENGTH)
  const worktreeLabel = normalizeNotificationText(args.worktreeLabel, NOTIFICATION_LABEL_MAX_LENGTH)
  if (repoLabel && worktreeLabel) {
    return { title: repoLabel, body: worktreeLabel }
  }
  return {
    title: worktreeLabel || repoLabel || translate('notifications.workspaceFallback', 'workspace'),
    body: ''
  }
}

function normalizeNotificationText(value: string | null | undefined, maxLength: number): string {
  const normalized = value?.replace(/\s+/g, ' ').trim() ?? ''
  if (normalized.length <= maxLength) {
    return normalized
  }
  const truncated = normalized.slice(0, maxLength - 1)
  const lastCode = truncated.charCodeAt(truncated.length - 1)
  const safeTruncated =
    lastCode >= 0xd800 && lastCode <= 0xdbff ? truncated.slice(0, -1) : truncated
  return `${safeTruncated}…`
}
