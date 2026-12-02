import { installBrowserGuestNativeToolKeys } from './browser/element-grab/browser-guest-native-tool-keys'
import { installBrowserGuestExecution } from './browser/element-grab/browser-guest-execution'
import type { ContextBridge, IpcRenderer, WebFrame } from 'electron'
import { installBrowserPasswordDetector } from './browser/passwords/browser-password-detector'
import {
  installBrowserWindowCloseGuard,
  PRELOAD_BROWSER_GUEST_WINDOW_CLOSE_CHANNEL
} from './browser-window-close-installation'
import { installBrowserWindowPrompt } from './browser-window-prompt-installation'
import { installNativeChatVisualGuestTheme } from './native-chat-visual-guest-theme'
import { installBrowserVisualZoom } from './browser-visual-zoom'

// Raw require keeps the sandboxed preload standalone in the CJS build.
const electron: {
  contextBridge: ContextBridge
  ipcRenderer: Pick<IpcRenderer, 'send' | 'sendToHost' | 'sendSync' | 'on'>
  webFrame: WebFrame
} = require('electron')
const { contextBridge, ipcRenderer } = electron
installNativeChatVisualGuestTheme(ipcRenderer, electron.webFrame)

// Subframe window.close() is already inert; preserve the frame's own implementation.
if (process.isMainFrame) {
  installBrowserVisualZoom(ipcRenderer)
  contextBridge.executeInMainWorld({
    func: installBrowserWindowCloseGuard,
    args: [() => ipcRenderer.sendToHost(PRELOAD_BROWSER_GUEST_WINDOW_CLOSE_CHANNEL)]
  })
}
// Electron reports no frame removal; a site iframe's demand for header rewrites ends with it.
// Only those sites' documents report, so ordinary iframes send main nothing.
if (!process.isMainFrame) {
  window.addEventListener('pagehide', () => {
    if (isHeaderRewriteSiteHost(location.hostname.toLowerCase())) {
      ipcRenderer.send(BROWSER_GUEST_SUBFRAME_UNLOADED_CHANNEL)
    }
  })
}
// Electron's visibilityState override runs in every frame of the guest.
installBrowserGuestPageVisibilityReport((state) =>
  ipcRenderer.send(BROWSER_GUEST_PAGE_VISIBILITY_CHANNEL, state)
)
// Every frame's links can open popups, so every frame reports chord clicks.
installBrowserGuestLinkChordClickReport((click) =>
  ipcRenderer.send(BROWSER_GUEST_LINK_CHORD_CLICK_CHANNEL, click)
)

// Why no contextBridge exposure: page script must not be able to call into the detector.
installBrowserPasswordDetector({
  send: (channel, payload) => ipcRenderer.send(channel, payload),
  on: (channel, listener) => {
    ipcRenderer.on(channel, (_event, payload: unknown) => listener(payload))
  }
})
