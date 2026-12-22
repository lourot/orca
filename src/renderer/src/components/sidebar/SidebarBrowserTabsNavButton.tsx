import React from 'react'
import { Globe } from 'lucide-react'
import { useAppStore } from '@/store'
import { cn } from '@/lib/class-names'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { HideSidebarMenu } from './chrome/sidebar-nav-controls'

export function shouldShowBrowserTabsButton(
  settings: Partial<Pick<GlobalSettings, 'showBrowserTabsButton'>> | null | undefined
): boolean {
  return settings?.showBrowserTabsButton !== false
}

/** Sidebar shortcut to the Browser page: open browser tabs and recently opened local files. */
export function SidebarBrowserTabsNavButton(): React.JSX.Element | null {
  const show = useAppStore((s) => shouldShowBrowserTabsButton(s.settings))
  const active = useAppStore((s) => s.activeView === 'browser-tabs')
  const openBrowserTabsPage = useAppStore((s) => s.openBrowserTabsPage)
  const updateSettings = useAppStore((s) => s.updateSettings)
  const hide = React.useCallback(() => {
    void updateSettings({ showBrowserTabsButton: false })
  }, [updateSettings])

  if (!show) {
    return null
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          onClick={openBrowserTabsPage}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight transition-colors',
            active
              ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
              : 'text-worktree-sidebar-foreground/60 hover:bg-worktree-sidebar-foreground/8'
          )}
        >
          <Globe
            className={cn('size-4 shrink-0', !active && 'text-worktree-sidebar-foreground/30')}
            strokeWidth={active ? 2.25 : 1.75}
          />
          <span className="flex-1">
            {translate('auto.components.sidebar.SidebarNav.browserTabs', 'Browser')}
          </span>
        </button>
      </ContextMenuTrigger>
      <HideSidebarMenu onHide={hide} />
    </ContextMenu>
  )
}
