import { mix } from '../core/geometry.ts'
import type { Point } from '../core/model.ts'
import { alignment } from '../transit/alignment.ts'
import type { TransitPlan } from '../transit/model.ts'
import { bogie, stock, timing } from '../transit/running.ts'
import type { Hub } from './hubs.ts'

export function freightRoute(plan: TransitPlan, hub: Hub) {
  const line = plan.lines.find((line) => line.id === hub.line)!
  const stops = line.stops.map((id) => plan.stops.find((s) => s.id === id)!)
  const from = line.stops.indexOf(hub.stop!)
  const to = line.stops.indexOf(hub.exit!)
  // Keep the tangents of the complete line even when the train joins midway.
  const sections = alignment(stops, 'rail', line.guides).slice(
    Math.min(from, to),
    Math.max(from, to),
  )
  const track = sections.flatMap((s, i) => (i ? s.slice(1) : s))
  if (from > to) track.reverse()
  const profile = timing('rail', track)
  return { track, direction: from > to ? -line.id : line.id, seconds: profile.seconds * 1.5 }
}

export function freightCars(track: Point[], fraction: number) {
  const profile = timing('rail', track)
  const centre = profile.along(fraction * profile.seconds)
  const { count, pitch, bogies } = stock('rail')
  return Array.from({ length: count }, (_, i) => {
    const d = centre + ((count - 1) / 2 - i) * pitch
    const front = bogie(track, d + bogies / 2)
    const rear = bogie(track, d - bogies / 2)
    const angle = Math.atan2(front.y - rear.y, front.x - rear.x)
    return { point: mix(front, rear, 0.5), angle, length: pitch - 1 }
  })
}
