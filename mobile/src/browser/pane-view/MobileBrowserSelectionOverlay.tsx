import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import {
  mapBrowserPointToScreen,
  type BrowserFrameGeometry,
  type BrowserZoomState
} from '../page-interaction/browser-touch-geometry'
import {
  selectionHandle,
  type BrowserSelection
} from '../page-interaction/use-mobile-browser-selection'
import { useThemedStyles } from '../../theme/themed-styles'
import { mobileBrowserPaneStylesSheet as stylesSheet } from './mobile-browser-pane-styles'

export function MobileBrowserSelectionOverlay({
  selection,
  geometry,
  zoom
}: {
  selection: BrowserSelection
  geometry: BrowserFrameGeometry
  zoom: BrowserZoomState
}) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(stylesSheet)
  const [height, setHeight] = useState(46)
  const { display, actions } = selection
  if (!display) {
    return null
  }
  const { hit, adjusting, copying, preview } = display
  const scale = geometry.scale * geometry.pageScale * zoom.scale
  const start = selectionHandle(hit, 'start', geometry, zoom)
  const end = selectionHandle(hit, 'end', geometry, zoom)
  const above = start.y - height - 16
  const below = end.y + 16
  const top =
    above >= 4
      ? above
      : below + height <= geometry.viewportHeight
        ? below
        : Math.max(0, (geometry.viewportHeight - height) / 2)
  return (
    <>
      {hit.rects.map((rect) => {
        const { x, y } = mapBrowserPointToScreen(rect, geometry, zoom)
        return (
          <View
            key={`${rect.x}:${rect.y}:${rect.width}:${rect.height}`}
            pointerEvents="none"
            style={[
              styles.highlight,
              { left: x, top: y, width: rect.width * scale, height: rect.height * scale }
            ]}
          />
        )
      })}
      {(['start', 'end'] as const).map((edge) => {
        const knob = edge === 'start' ? start : end
        const pos =
          preview?.edge === edge
            ? mapBrowserPointToScreen(preview.point, geometry, zoom)
            : knob.caret
        const x = Math.max(7, Math.min(geometry.viewportWidth - 7, knob.x + pos.x - knob.caret.x))
        const y = Math.max(7, Math.min(geometry.viewportHeight - 7, knob.y + pos.y - knob.caret.y))
        return (
          <View
            key={edge}
            pointerEvents="none"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={
              edge === 'start'
                ? t('browser.selection.start', 'Selection start')
                : t('browser.selection.end', 'Selection end')
            }
            accessibilityValue={{ text: hit.text }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) =>
              actions.step(edge, e.nativeEvent.actionName === 'increment' ? 1 : -1)
            }
            style={[styles.handle, { left: x - 22, top: y - 22 }]}
          >
            <View
              style={[
                styles.stem,
                { top: 22 + Math.min(0, pos.y - y), height: Math.abs(pos.y - y) }
              ]}
            />
            <View style={styles.knob} />
          </View>
        )
      })}
      {!adjusting && (
        <View
          style={[styles.selectionMenu, { top }]}
          onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        >
          {[
            { label: t('common.copy', 'Copy'), press: actions.copy },
            { label: t('browser.selection.rightClick', 'Right-click'), press: actions.rightClick },
            { label: t('common.cancel', 'Cancel'), press: actions.dismiss }
          ].map(({ label, press }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              disabled={copying}
              style={styles.selectionAction}
              onPress={press}
            >
              <Text style={styles.selectionLabel}>{label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </>
  )
}
