export const AWAIT_CLICK_SCRIPT = `(async function() {
  // Async returns an intrinsic Promise Electron unwraps even when Zone.js replaces global Promise.
  return await new Promise(function(resolve, reject) {
    'use strict';
    var grab = window.__orcaGrab;
    if (!grab) {
      reject(new Error('Grab not armed'));
      return;
    }

    // Pick what is under the pointer now: the hover element may be stale if animation frames stalled.
    function elementAtEvent(e) {
      var hit = typeof grab.pickAt === 'function' ? grab.pickAt(e.clientX, e.clientY) : null;
      return hit || grab.getCurrentElement();
    }

    function extractSelectedPayload(el) {
      try {
        return grab.extractPayload(el);
      } catch (error) {
        grab.cleanup();
        reject(error instanceof Error ? error : new Error('Failed to extract element context'));
        return null;
      }
    }

    // The overlay blocks the press and hands it here; a later await replaces this one.
    grab.onPick = function(e) {
      grab.onPick = null;
      var el = elementAtEvent(e);
      if (!el) {
        grab.cleanup();
        reject(new Error('cancelled'));
        return;
      }
      var payload = extractSelectedPayload(el);
      if (!payload) return;
      // Keep the selected element outlined while the renderer shows its copy menu.
      grab.freezeHighlight(payload.page.capturedAt);
      // The marker opens the action menu instead of auto-copying.
      resolve(e.type === 'contextmenu' ? { __orcaContextMenu: true, payload: payload } : payload);
    };

    grab.cancelAwait = function() {
      grab.cleanup();
      // Resolve cancellation to avoid guest-console errors during normal teardown.
      resolve({ __orcaCancelled: true });
    };
  });
})()`

export const FINALIZE_SCRIPT = `(function() {
  'use strict';
  var grab = window.__orcaGrab;
  if (!grab) return null;
  var el = grab.getCurrentElement();
  if (!el) return null;
  var payload = null;
  try {
    payload = grab.extractPayload(el);
  } catch (e) {
    grab.cleanup();
    return null;
  }
  grab.cleanup();
  return payload;
})()`

// Extract without ending grab mode, so shortcut copy can keep selecting.
export const EXTRACT_HOVER_SCRIPT = `(function() {
  'use strict';
  var grab = window.__orcaGrab;
  if (!grab) return null;
  var el = grab.getCurrentElement();
  if (!el) return null;
  try {
    return grab.extractPayload(el);
  } catch (e) {
    return null;
  }
})()`

// Read-only: the picked element stays outlined and armed.
export const READ_SELECTED_TEXT_SCRIPT = `(function() {
  'use strict';
  var grab = window.__orcaGrab;
  return grab && typeof grab.readSelectedText === 'function' ? grab.readSelectedText() : null;
})()`

export const TEARDOWN_SCRIPT = `(function() {
  'use strict';
  var grab = window.__orcaGrab;
  if (!grab) return true;
  // Settle the outstanding executeJavaScript call before removing grab state.
  if (grab.cancelAwait) {
    grab.cancelAwait();
  } else {
    grab.cleanup();
  }
  return true;
})()`
