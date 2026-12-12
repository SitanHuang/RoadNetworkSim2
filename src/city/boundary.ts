import type { City, Junction, Road } from '../core/model.ts'
import { bounds } from '../core/space.ts'
import { distance } from '../core/geometry.ts'

export function gatewayLabel(n: Junction, road: Road) {
  const inner = road.a === n.id ? road.points[1] : road.points.at(-2)!
  const heading = Math.round((Math.atan2(n.y - inner.y, n.x - inner.x) * 4) / Math.PI)
  const direction = [
    'East',
    'Southeast',
    'South',
    'Southwest',
    'West',
    'Northwest',
    'North',
    'Northeast',
  ][(heading + 8) % 8]
  return direction + ' · ' + (road.name || 'Expressway ' + n.id)
}

// Only open expressway terminals pointing away from the built area are
// candidates. A junction that a player has edited keeps its own settings.
export function reconcileTerminals(city: City) {
  if (!city.boundary) {
    for (const n of city.nodes) if (n.gateway?.automatic) delete n.gateway
    return
  }
  const ends = new Map<number, Road | null>()
  for (const road of city.roads) {
    for (const id of [road.a, road.b]) ends.set(id, ends.has(id) ? null : road)
  }
  const box = bounds(city.nodes)
  const center = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
  const radius = Math.max(box.right - box.left, box.bottom - box.top)
  for (const n of city.nodes) {
    if (n.localOnly || (n.gateway && !n.gateway.automatic)) continue
    const road = ends.get(n.id)
    delete n.gateway
    if (!road || road.kind !== 'highway' || road.closed || road.oneWay) continue
    const inner = road.a === n.id ? road.points[1] : road.points.at(-2)!
    if (
      distance(n, center) < Math.max(350, radius * 0.34) ||
      (n.x - inner.x) * (n.x - center.x) + (n.y - inner.y) * (n.y - center.y) <= 0
    )
      continue
    n.gateway = {
      name: gatewayLabel(n, road),
      automatic: true,
      inbound: 0,
      outbound: 0,
      through: 0,
    }
  }
  updateExternalDemand(city)
}

export function updateExternalDemand(city: City) {
  if (!city.boundary) return
  const entries = city.nodes.filter((n) => n.gateway?.automatic)
  if (!entries.length) return
  let residents = 0,
    jobs = 0
  for (const z of city.zones) {
    if (z.use === 'housing') residents += z.occupied
    if (['office', 'industry', 'retail', 'hospital'].includes(z.use)) jobs += z.occupied
  }
  const share = city.boundary / entries.length
  for (const n of entries) {
    const g = n.gateway!
    g.inbound = Math.round(
      Math.min(900, (jobs * 0.035 + Math.max(0, jobs - 0.55 * residents) * 0.09) * share),
    )
    g.outbound = Math.round(
      Math.min(900, (residents * 0.02 + Math.max(0, 0.55 * residents - jobs) * 0.09) * share),
    )
    g.through = Math.round(share * (400 + Math.min(700, (jobs + residents) * 0.012)))
  }
}
