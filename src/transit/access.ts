import { develops } from '../city/development.ts'
import type { Game } from '../city/game.ts'
import { distance } from '../core/geometry.ts'
import type { Point, Zone } from '../core/model.ts'
import { WalkNetwork } from '../walk/network.ts'
import type { Footpath, WalkRoute } from '../walk/model.ts'
import type { Stop } from './model.ts'
import { radius, platformWalk, type TransitNetwork } from './network.ts'

export function stationRange(network: TransitNetwork, stop: Stop) {
  const serves = network.serves.get(stop.id)
  if (serves?.length)
    return serves.some((p) => p.line.mode !== 'bus') ? radius('metro') : radius('bus')
  return radius(stop.platform ?? 'bus')
}

type Entrance = {
  point: Point
  status: 'reached' | 'detour' | 'gap'
  route?: WalkRoute
}

export interface DistrictAccess {
  zone: Zone
  total: number
  fallback: boolean
  reached: number
  nearby: Entrance[]
}

const cached = new WeakMap<
  TransitNetwork,
  { stop: number; limit: number; rows: DistrictAccess[] }
>()

export function stationAccess(game: Game, id: number, limit: number) {
  const { transit, demand } = game.sim
  const network = transit.network
  const previous = cached.get(network)
  if (previous?.stop === id && previous.limit === limit) return previous.rows
  const stop = network.stops.get(id)!
  const rows: DistrictAccess[] = []
  for (const zone of game.city.zones) {
    const doors = demand.driveways.get(zone.id)!
    const nearby: Entrance[] = []
    let reached = 0
    for (const door of doors.length ? doors : [undefined]) {
      const point = door
        ? network.foot.doorway(door)!
        : network.foot.approachPoint(zone, stop.entrance ?? stop)
      if (distance(point, stop) > limit) continue
      const route = network.walkRoutes(zone.id, door).get(id)
      if (route && route.metres <= limit) {
        nearby.push({ point, route, status: 'reached' })
        reached++
      } else {
        // The longer search only explains missed entrances. It never qualifies a trip.
        const alternative = route ?? platformWalk(network.foot, point, stop, 2 * limit)
        nearby.push({ point, route: alternative, status: alternative ? 'detour' : 'gap' })
      }
    }
    if (!nearby.length) continue
    nearby.sort((a, b) => (a.route?.metres ?? Infinity) - (b.route?.metres ?? Infinity))
    rows.push({ zone, total: doors.length || 1, fallback: !doors.length, reached, nearby })
  }
  rows.sort(
    (a, b) => b.nearby.length - b.reached - (a.nearby.length - a.reached) || b.reached - a.reached,
  )
  cached.set(network, { stop: id, limit, rows })
  return rows
}

export function accessTotals(rows: DistrictAccess[]) {
  let residents = 0,
    jobs = 0
  const counts = { reached: 0, detour: 0, gap: 0 }
  for (const { zone, total, reached, nearby } of rows) {
    for (const entry of nearby) counts[entry.status]++
    const share = (zone.occupied * reached) / total
    if (zone.use === 'housing') residents += share
    else if (develops(zone.use)) jobs += share
  }
  return { residents, jobs, ...counts }
}

// A new link changes sidewalk attachments, while the sample of district
// entrances stays fixed. Reuse those entrance positions for the comparison.
export function previewAccess(game: Game, id: number, limit: number, path: Footpath) {
  const { city } = game
  const network = game.sim.transit.network
  const stop = network.stops.get(id)!
  const foot = new WalkNetwork({
    ...city,
    walk: { enabled: true, paths: [...(city.walk?.paths ?? []), path] },
  })
  const rows = stationAccess(game, id, limit).map((r) => {
    let reached = 0
    const nearby = r.nearby.map(({ point }): Entrance => {
      const route = platformWalk(foot, point, stop, 2 * limit)
      if (!route) return { point, status: 'gap' }
      if (route.metres > limit) return { point, route, status: 'detour' }
      reached++
      return { point, route, status: 'reached' }
    })
    return { ...r, reached, nearby }
  })
  return accessTotals(rows)
}
