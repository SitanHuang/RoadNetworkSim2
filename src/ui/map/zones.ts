import type { Point } from '../../core/model.ts'
import { bounds, type Bounds } from '../../core/space.ts'
import type { View } from '../view.ts'

const footprints = new WeakMap<Point[], Bounds>()

// Layout edits replace a polygon's point list. Keep its extent only for the
// lifetime of that list, including time spent in the undo history.
export function visibleZone(polygon: Point[], view: View, margin: number) {
  let box = footprints.get(polygon)
  if (!box) footprints.set(polygon, (box = bounds(polygon)))
  const dx = (view.width * 0.7) / view.zoom + margin
  const dy = (view.height * 0.7) / view.zoom + margin
  return (
    box.left <= view.x + dx &&
    box.right >= view.x - dx &&
    box.top <= view.y + dy &&
    box.bottom >= view.y - dy
  )
}
