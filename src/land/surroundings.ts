import { center, distance } from '../core/geometry.ts'
import type { City, Point, Road } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { pedestrian } from '../transit/walking.ts'
import type { Graph } from '../core/routes.ts'
import { speed } from '../walk/network.ts'

const radius = 250

// Integrate a line of sources in short pieces. The same street divided at
// several junctions should have nearly the same influence as one long link.
function roadWeight(road: Road, p: Point) {
  let weight = 0
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1],
      b = road.points[i]
    if (
      p.x < Math.min(a.x, b.x) - radius ||
      p.x > Math.max(a.x, b.x) + radius ||
      p.y < Math.min(a.y, b.y) - radius ||
      p.y > Math.max(a.y, b.y) + radius
    )
      continue
    const length = distance(a, b)
    const parts = Math.ceil(length / 20)
    for (let j = 0; j < parts; j++) {
      const t = (j + 0.5) / parts
      const x = a.x + (b.x - a.x) * t - p.x,
        y = a.y + (b.y - a.y) * t - p.y
      const square = x * x + y * y
      if (square <= radius * radius) weight += length / parts / (square + 100)
    }
  }
  return weight / Math.PI
}

function siteGeometry(city: City, sim: Simulation) {
  const { foot } = sim.transit.network
  const sites = new SpatialIndex<number>(250)
  const centres = city.zones.map((z, i) => {
    const point = center(z.polygon)
    sites.insert(i, bounds([point]))
    return point
  })
  const points = city.zones.map((z, i) => {
    const c = centres[i]
    let best = Infinity,
      point = c
    for (const entry of sim.demand.driveways.get(z.id) ?? []) {
      const p = foot.doorway(entry)
      if (!p) continue
      const gap = distance(p, c)
      if (gap < best) {
        best = gap
        point = p
      }
    }
    return point
  })
  const roads = centres.map(() => new Map<number, number>())
  for (const road of city.roads) {
    if (road.tunnel) continue
    for (const i of sites.within(bounds(road.points, radius))) {
      const weight = roadWeight(road, centres[i])
      if (weight) roads[i].set(road.id, weight)
    }
  }
  const severance = centres.map((c, i) => {
    const nearby = []
    for (const j of sites.within(bounds([c], 800))) {
      if (i === j) continue
      const gap = distance(c, centres[j])
      if (gap <= 800) nearby.push({ gap, j })
    }
    nearby.sort((a, b) => a.gap - b.gap)
    let total = 0
    const n = Math.min(2, nearby.length)
    for (let k = 0; k < n; k++) {
      const a = points[i],
        b = points[nearby[k].j]
      const metres = foot.route(a, b, 1600)?.metres ?? Infinity
      if (metres) total += Math.max(0, 1 - distance(a, b) / metres)
    }
    return n ? total / n : 0
  })
  const walks = new Map<number, Float64Array>()
  function walkTimes(i: number) {
    let row = walks.get(i)
    if (row) return row
    const metres = foot.distancesTo([points[i]], 4000)
    row = Float64Array.from(points, (p) => (metres(p) * 1.7) / speed)
    if (walks.size >= 48) walks.delete(walks.keys().next().value!)
    walks.set(i, row)
    return row
  }
  return { centres, sites, roads, severance, walkTimes }
}

// The road graph is replaced on layout edits. Only geometry and
// walking distances survive a change in occupancy, traffic or timetable.
const cache = new WeakMap<Graph, ReturnType<typeof siteGeometry>>()

export function surroundings(city: City, sim: Simulation) {
  const { network, state } = sim.transit
  let layout = cache.get(sim.graph)
  if (!layout) {
    layout = siteGeometry(city, sim)
    cache.set(sim.graph, layout)
  }
  const { centres, sites, roads, severance, walkTimes } = layout
  const traffic = new Map<number, number>()
  for (const t of sim.traffic.values()) {
    const flow = Math.max(t.flow, (60 * t.count * t.speed) / t.edge.length)
    if (!flow) continue
    const id = t.edge.road.id
    const kmh = t.count ? t.speed * 3.6 : t.edge.road.speed
    traffic.set(id, (traffic.get(id) ?? 0) + flow * Math.max(0.25, kmh / 50))
  }
  const noise = roads.map((weights) => {
    let pressure = 0
    for (const [road, weight] of weights) pressure += weight * (traffic.get(road) ?? 0)
    return pressure / (pressure + 10 / 25)
  })
  const footfall = new Uint32Array(centres.length)
  function count(positions: ArrayLike<number>, stride: number) {
    for (let k = 0; k < positions.length; k += stride) {
      const p = { x: positions[k], y: positions[k + 1] }
      for (const i of sites.within(bounds([p], 100)))
        if (distance(p, centres[i]) <= 100) footfall[i]++
    }
  }
  count(sim.walk.positions(sim.time), 2)
  const steps: number[] = [],
    ids: number[] = []
  for (const rider of state.walking) pedestrian(network, rider, state.now, steps, ids)
  for (const queue of Object.values(state.queues))
    for (const rider of queue)
      if (rider.ready > state.now) pedestrian(network, rider, state.now, steps, ids)
  count(steps, 4)
  return { centres, walkTimes, severance, noise, footfall }
}
