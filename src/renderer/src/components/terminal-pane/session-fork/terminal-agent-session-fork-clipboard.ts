import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'

async function writeAndFocus(args: {
  text: string
  focusSource: () => void
  successMessage: string
  failureMessage: string
}): Promise<boolean> {
  try {
    await window.api.ui.writeTerminalClipboardText(args.text)
    toast.message(args.successMessage)
    args.focusSource()
    return true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : args.failureMessage)
    args.focusSource()
    return false
  }
}

export async function copyAgentSessionForkContext(fork: {
  prompt: string
  focusSource: () => void
}): Promise<boolean> {
  return writeAndFocus({
    text: fork.prompt,
    focusSource: fork.focusSource,
    successMessage: translate(
      'auto.components.terminal.pane.terminal.agent.session.fork.c00421d320',
      'Fork context copied. Launch an agent and paste it to start the fork.'
    ),
    failureMessage: translate(
      'auto.components.terminal.pane.terminal.agent.session.fork.2317900211',
      'Failed to copy fork context.'
    )
  })
}
