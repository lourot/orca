/** Throttle leases held while a page's picker is armed, so hover and capture keep painting. */
export class GrabGuestActiveLeases {
  private readonly releaseByPageId = new Map<string, () => void>()
  private readonly owner: { holdGuestActive(guestWebContentsId: number): () => void }

  constructor(owner: { holdGuestActive(guestWebContentsId: number): () => void }) {
    this.owner = owner
  }

  hold(pageId: string, guest: Electron.WebContents): void {
    // Acquire before releasing the previous lease so a re-arm never drops the count to zero, which
    // would re-throttle and replay a hide on the visible guest mid-annotation.
    const previous = this.releaseByPageId.get(pageId)
    this.releaseByPageId.set(pageId, this.owner.holdGuestActive(guest.id))
    previous?.()
  }

  release(pageId: string): void {
    const release = this.releaseByPageId.get(pageId)
    this.releaseByPageId.delete(pageId)
    release?.()
  }

  /** The page's current lease, to tell whether a re-arm replaced it. */
  current(pageId: string): (() => void) | undefined {
    return this.releaseByPageId.get(pageId)
  }
}
