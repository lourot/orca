import type { Section } from './workspace-list-types'

/** Derive last-child, open-parent and continuing-ancestor facts from the rows left after filtering. */
export function withLineageGuides(sections: Section[]): Section[] {
  return sections.map((section) => {
    const data = section.data.map(({ row, view }) => ({ row, view: { ...view } }))
    data.forEach(({ view }, index) => {
      const depth = view.lineageDepth ?? 0
      const nextDepth = data[index + 1]?.view.lineageDepth ?? 0
      view.hasVisibleLineageChild = nextDepth > depth
      let sibling = false
      for (const later of data.slice(index + 1)) {
        const laterDepth = later.view.lineageDepth ?? 0
        if (laterDepth <= depth) {
          sibling = laterDepth === depth
          break
        }
      }
      view.isLastLineageChild = depth > 0 && !sibling
    })
    const continuing: number[] = []
    for (const { view } of data) {
      const depth = view.lineageDepth ?? 0
      while (continuing.length && continuing[continuing.length - 1]! >= depth) {
        continuing.pop()
      }
      view.continuingAncestors = [...continuing]
      if (depth > 0 && !view.isLastLineageChild) {
        continuing.push(depth)
      }
    }
    return { ...section, data }
  })
}
