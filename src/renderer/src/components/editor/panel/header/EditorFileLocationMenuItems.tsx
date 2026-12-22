import { Copy, ExternalLink, History } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { LocalOnlyMenuHint } from '@/components/ui/local-only-menu-hint'
import { useAppStore } from '@/store/index'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import {
  isLocalPathOpenBlocked,
  isRevealOrEditorOpenBlocked
} from '@/lib/files/os-open/local-path-open-guard'
import {
  getRevealInFileManagerLabel,
  getOpenFileRevealOwner,
  revealInFileManager
} from '@/lib/files/os-open/reveal-in-file-manager'
import { useTranslate } from '@/i18n/use-translate'
import { findFirstIndexedWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner-index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { openFileInGitGuiBlame } from './git-gui-blame-open'

export function EditorFileLocationMenuItems({
  file,
  onCopyPath
}: {
  file: OpenFile
  onCopyPath: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const revealOwner = useAppStore((state) => getOpenFileRevealOwner(state, file))
  const revealBlocked = isRevealOrEditorOpenBlocked(revealOwner)
  // Folder workspaces have no git worktree, so they get no blame item.
  const worktreePath = useAppStore(
    (state) => findFirstIndexedWorktree(selectWorktreesByRepo(state), file.worktreeId)?.path ?? null
  )
  const blameBlocked = isLocalPathOpenBlocked(revealOwner)

  return (
    <>
      <DropdownMenuItem
        disabled={revealBlocked}
        onSelect={() => void revealInFileManager(file.filePath, revealOwner)}
      >
        <ExternalLink />
        {getRevealInFileManagerLabel(t)}
        {revealBlocked ? <LocalOnlyMenuHint /> : null}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={onCopyPath}>
        <Copy />
        {t('auto.components.editor.EditorPanelHeader.7c08a1f990', 'Copy Path')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void window.api.ui.writeClipboardText(file.relativePath)}>
        <Copy />
        {t('auto.components.editor.EditorPanelHeader.269ce4842b', 'Copy Relative Path')}
      </DropdownMenuItem>
      {worktreePath && window.api.shell.openGitGuiBlame ? (
        <DropdownMenuItem
          disabled={blameBlocked}
          onSelect={() => void openFileInGitGuiBlame(file.filePath, worktreePath, revealOwner)}
        >
          <History />
          {t('editor.gitGuiBlame.open', 'Open in git gui blame')}
          {blameBlocked ? <LocalOnlyMenuHint /> : null}
        </DropdownMenuItem>
      ) : null}
    </>
  )
}
