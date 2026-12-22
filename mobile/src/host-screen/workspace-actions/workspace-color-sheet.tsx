import { useEffect, useRef, useState } from 'react'
import { Pressable, Text, View, ScrollView, ActivityIndicator } from 'react-native'
import { SwitchRow } from '../workspace-options/workspace-option-rows'
import { ListGroup, SectionHeader } from '../../components/list/ListGroup'
import { Check } from 'lucide-react-native'
import {
  normalizeWorkspaceColorTag,
  resolveWorkspaceColorTagSelection,
  WORKSPACE_COLOR_TAG_SWATCHES
} from '../../../../src/shared/workspace-color-tag'
import { spacing } from '../../theme/mobile-theme'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { HostScreenController } from '../use-host-screen-controller'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { readColorOwner } from './workspace-color-mutation'

function Swatches({
  values,
  selected,
  onPick,
  disabled
}: {
  values: readonly string[]
  selected: readonly string[]
  onPick: (color: string) => void
  disabled?: boolean
}) {
  const colors = useMobileColors()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {values.map((color) => {
        const checked = selected.includes(color)
        return (
          <Pressable
            key={color}
            accessibilityRole="checkbox"
            accessibilityLabel={color}
            accessibilityState={{ checked, disabled }}
            disabled={disabled}
            onPress={() => onPick(color)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                borderWidth: checked ? 2 : 1,
                borderColor: checked ? colors.textPrimary : colors.textMuted,
                backgroundColor: color,
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {checked && (
                <View style={{ backgroundColor: colors.bgPanel, borderRadius: 9 }}>
                  <Check size={17} color={colors.textPrimary} />
                </View>
              )}
            </View>
          </Pressable>
        )
      })}
    </View>
  )
}

function catalogColors(rows: Worktree[]) {
  return rows.flatMap((row) => {
    const color = normalizeWorkspaceColorTag(row.colorTag)
    return color && !row.isArchived ? [color] : []
  })
}

export function VisualFilterControls({ controller }: { controller: HostScreenController }) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const { visualFilters: filters, setVisualFilters: set } = controller
  const values = [...new Set([...catalogColors(controller.displayWorktrees), ...filters.colors])]
  const offline = controller.connState !== 'connected'
  return (
    <View>
      <SectionHeader title={t('hostScreen.visual.local', 'On this phone')} first />
      <ListGroup>
        <SwitchRow
          label={t('hostScreen.visual.projects', 'Colored projects')}
          value={filters.coloredProjects}
          onChange={(coloredProjects) => set({ ...filters, coloredProjects })}
        />
        {offline ? (
          <Text style={{ padding: spacing.lg, color: colors.textSecondary }}>
            {t('hostScreen.visual.offline', 'Agent activity requires a connection')}
          </Text>
        ) : (
          <SwitchRow
            label={t('hostScreen.visual.activity', 'Live agent activity')}
            value={filters.activeAgents}
            onChange={(activeAgents) => set({ ...filters, activeAgents })}
          />
        )}
      </ListGroup>
      <View style={{ paddingHorizontal: spacing.sm }}>
        <Swatches
          values={values}
          selected={filters.colors}
          onPick={(color) =>
            set({
              ...filters,
              colors: filters.colors.includes(color)
                ? filters.colors.filter((value) => value !== color)
                : [...filters.colors, color]
            })
          }
        />
      </View>
      {(controller.visualFilterCount > 0 || filters.activeAgents) && (
        <Pressable
          onPress={controller.clearVisualFilters}
          style={{ padding: spacing.lg }}
          accessibilityRole="button"
        >
          <Text style={{ color: colors.textPrimary }}>
            {t('hostScreen.visual.clear', 'Clear mobile filters')}
          </Text>
        </Pressable>
      )}
    </View>
  )
}

/** The row's owner as its host reads it now; then the list that shows it refreshes. */
async function refreshColorOwner(controller: HostScreenController, row: Worktree) {
  const { client, connState, catalog } = controller
  if (!client || connState !== 'connected') {
    return undefined
  }
  const { servers, sidebarFeed } = catalog.colorOwnerSources
  const fresh = await readColorOwner(client, row, servers.data?.hosts ?? [])
  if (row.hostId?.startsWith('runtime:')) {
    void servers.refetch()
  } else {
    void catalog.fetchWorktrees()
  }
  sidebarFeed?.refresh()
  return fresh
}

export function WorkspaceColorSheet({
  controller,
  row,
  onClose,
  enabled
}: {
  controller: HostScreenController
  row: Worktree
  onClose: () => void
  enabled: boolean
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const [current, setCurrent] = useState(normalizeWorkspaceColorTag(row.colorTag))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<string | null | undefined>(undefined)
  const generation = useRef(0)
  useEffect(() => {
    setBusy(false)
    return () => {
      generation.current++
    }
  }, [controller.client, controller.hostId, row, enabled])
  const values = [
    ...new Set([
      ...WORKSPACE_COLOR_TAG_SWATCHES,
      ...catalogColors(controller.displayWorktrees),
      ...(current ? [current] : [])
    ])
  ]
  async function save(chosen?: string | null) {
    if (!enabled || busy) {
      return
    }
    const id = ++generation.current
    setBusy(true)
    setMessage('')
    const conflict = t('hostScreen.visual.changed', 'Color changed. Choose again.')
    try {
      const read = async () => {
        const fresh = await refreshColorOwner(controller, row)
        if (
          !fresh ||
          fresh.workspaceKind !== row.workspaceKind ||
          fresh.worktreeInstanceId !== row.worktreeInstanceId
        ) {
          throw new Error('Workspace unavailable')
        }
        return normalizeWorkspaceColorTag(fresh.colorTag)
      }
      if (chosen !== undefined) {
        const before = await read()
        if (id !== generation.current) {
          return
        }
        if (before !== current) {
          setCurrent(before)
          setMessage(conflict)
          return
        }
        pending.current = resolveWorkspaceColorTagSelection(current, chosen)
        try {
          await controller.actions.setWorkspaceColor(row, pending.current)
        } catch {
          // A lost acknowledgement can still mean the owner committed the change.
        }
      }
      if (id !== generation.current) {
        return
      }
      const actual = await read()
      if (id !== generation.current) {
        return
      }
      if (actual === pending.current) {
        onClose()
        return
      }
      pending.current = undefined
      setCurrent(actual)
      setMessage(
        actual === current
          ? t('hostScreen.visual.failed', 'Color was not saved. Try again.')
          : conflict
      )
    } catch {
      if (id === generation.current) {
        setMessage(t('hostScreen.visual.unconfirmed', 'Could not confirm the workspace color.'))
      }
    } finally {
      if (id === generation.current) {
        setBusy(false)
      }
    }
  }
  const blocked = busy || !enabled || pending.current !== undefined
  return (
    <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}>
      <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
        {row.displayName || row.repo}
      </Text>
      <Swatches
        values={values}
        selected={current ? [current] : []}
        disabled={blocked}
        onPick={(color) => void save(color)}
      />
      {busy && <ActivityIndicator />}
      {message && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.textSecondary }}>
          {message}
        </Text>
      )}
      {pending.current !== undefined && !busy ? (
        <Pressable
          accessibilityRole="button"
          disabled={!enabled}
          style={{ minHeight: 44 }}
          onPress={() => void save()}
        >
          <Text style={{ color: colors.textPrimary }}>
            {t('hostScreen.visual.check', 'Check again')}
          </Text>
        </Pressable>
      ) : (
        current && (
          <Pressable
            accessibilityRole="button"
            disabled={blocked}
            style={{ minHeight: 44 }}
            onPress={() => void save(null)}
          >
            <Text style={{ color: colors.textPrimary }}>
              {t('hostScreen.visual.remove', 'Remove color')}
            </Text>
          </Pressable>
        )
      )}
    </ScrollView>
  )
}
