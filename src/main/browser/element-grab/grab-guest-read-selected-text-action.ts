/** Overlay action branch: text selected inside the picked element while its note is still open. */
export const GRAB_GUEST_READ_SELECTED_TEXT_ACTION = `    if (action === 'readSelectedText') {
      if (!selectedEl || !pickerFrameDom.isConnected(selectedEl)) return null;
      return getSelectedText(pickerFrameDom.ownerDocument(selectedEl) || document, selectedEl) || null;
    }`
