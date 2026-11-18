import type { FolderWorkspace } from '../../../shared/folder-workspace-types'
import type { WorkspaceAttachmentMutation } from '../../../shared/workspace-attachment-mutation'

/** The folder-workspace fields a persisted update may change. */
export type FolderWorkspacePersistenceUpdates = Partial<
  Pick<
    FolderWorkspace,
    | 'name'
    | 'folderPath'
    | 'linkedTask'
    | 'linkedItems'
    | 'linkedTaskSourceContext'
    | 'comment'
    | 'isArchived'
    | 'isUnread'
    | 'isPinned'
    | 'sortOrder'
    | 'manualOrder'
    | 'workspaceStatus'
    | 'colorTag'
    | 'tags'
    | 'createdWithAgent'
    | 'pendingFirstAgentMessageRename'
    | 'firstAgentMessageRenameError'
    | 'lastActivityAt'
    | 'smartTier'
    | 'smartAt'
    | 'lastTerminalUseAt'
    | 'diffComments'
    | 'externalConversations'
    | 'generalNotes'
  >
> &
  WorkspaceAttachmentMutation
