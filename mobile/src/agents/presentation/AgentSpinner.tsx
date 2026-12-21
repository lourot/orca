import { useState } from 'react'
import { activityColors, questionColor } from '../theme/sidebar-status-colors'
import { Activity, MessageCircleQuestion } from 'lucide-react-native'
import { View } from 'react-native'
import type { AgentWorkingMode } from '../../../../src/shared/agent-status/contracts/agent-status-types'
import type { WorktreeStatus } from '../../../../src/shared/worktree/row-display/worktree-status-rollup'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { radii, type MobilePalette } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { useReducedMotionEnabled } from '../../platform/accessibility/use-reduced-motion'
import { ArrivalFade } from '../../components/motion/ArrivalFade'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import { AGENT_FAILURE_COLOR, AgentQuestionIcon, WorkingRing } from './AgentStateDot'

const STATUS_SLOT_SIZE = 12

export type AgentSpinnerStatus = WorktreeStatus | 'blocked' | 'waiting'

/** `status` null is a state not known yet (rows from the phone's store): the slot keeps its width, empty. */
export function AgentSpinner({
  status,
  workingMode
}: {
  status: AgentSpinnerStatus | null
  workingMode?: AgentWorkingMode
}) {
  const styles = useThemedStyles(stylesSheet)
  const [startedEmpty] = useState(status === null)
  if (startedEmpty) {
    return <ArrivingAgentStatus status={status} workingMode={workingMode} />
  }
  return status === null ? (
    <View style={styles.wrapper} />
  ) : (
    <AgentStatusGlyph status={status} workingMode={workingMode} />
  )
}

// Mounted with the empty slot, so the motion preference is read before the dot arrives and fades in.
function ArrivingAgentStatus({
  status,
  workingMode
}: {
  status: AgentSpinnerStatus | null
  workingMode?: AgentWorkingMode
}) {
  const styles = useThemedStyles(stylesSheet)
  const reducedMotion = useReducedMotionEnabled()
  if (status === null) {
    return <View style={styles.wrapper} />
  }
  return (
    <ArrivalFade animate={reducedMotion === false}>
      <AgentStatusGlyph status={status} workingMode={workingMode} />
    </ArrivalFade>
  )
}

function AgentStatusGlyph({
  status,
  workingMode
}: {
  status: AgentSpinnerStatus
  workingMode?: AgentWorkingMode
}) {
  const t = useMobileTranslation()
  const scheme = useMobileColorScheme()
  const monitoring =
    status === 'monitoring' || (status === 'working' && workingMode === 'monitoring')

  if (status === 'permission') {
    return (
      <View
        style={styles.wrapper}
        accessibilityLabel={t('worktree.agentRowDisplay.permission', 'Needs attention')}
      >
        <MessageCircleQuestion size={12} color={questionColor(scheme)} />
      </View>
    )
  }

  if (monitoring) {
    return (
      <View
        accessible
        style={styles.wrapper}
        accessibilityLabel={t('components.agentSpinner.monitoring', 'Monitoring background tasks')}
      >
        <Activity size={12} color={activityColors.working} />
      </View>
    )
  }

  if (status === 'unconfirmed') {
    return (
      <View
        style={styles.wrapper}
        accessibilityLabel={t('components.agentSpinner.unconfirmed', 'Couldn’t confirm')}
      >
        <View style={styles.dashedRing} />
      </View>
    )
  }

  if (status === 'working') {
    return (
      <View style={styles.wrapper}>
        <WorkingRing color={activityColors.working} style={styles.spinner} />
      </View>
    )
  }

  const color =
    status === 'interrupted'
      ? colors.textSecondary
      : status === 'failed'
        ? activityColors.failed
        : status === 'inactive'
          ? activityColors.idle
          : activityColors.done
  return (
    <View style={styles.wrapper}>
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  // Match desktop 12px shell/8px glyph so row baseline remains stable through status transitions.
  wrapper: {
    width: STATUS_SLOT_SIZE,
    height: STATUS_SLOT_SIZE,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill
  },
  dashedRing: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: activityColors.unconfirmed
  },
  spinner: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
    borderWidth: 2
  }
}))
