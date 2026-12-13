import { lotCell, roadMargin, zoneMargin } from './layout-changes.ts'
import { roadLevel } from './model.ts'
import type { Graph } from './routes.ts'
import { area, at, center, inside, length, mix, project } from './geometry.ts'
import { bounds, SpatialIndex } from './space.ts'
import type { City, Point, Road, Zone } from './model.ts'
import type { TerrainData } from '../terrain/model.ts'
import { dryConnection } from '../terrain/model.ts'

export interface Lot extends Point {
  road: number
  along: number
  side: number
  angle: number
  width: number
  depth: number
  rank: number
}

export type Driveway = { edge: number; x: number }

// Projection during edits can change the last few digits of an entrance
// position. Group requests at the same millimetre on the directed edge.
export function drivewayId(edge: number, x: number) {
  return edge + '/' + Math.round(x * 1000)
}

function hash(id: number) {
  let n = Math.imul(id ^ (id >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function dryLot(map: TerrainData, lot: Lot, kerb: Point) {
  const c = Math.cos(lot.angle),
    s = Math.sin(lot.angle)
  if (!dryConnection(map, kerb, lot)) return false
  for (const x of [-lot.width / 2, lot.width / 2])
    for (const y of [-lot.depth / 2, lot.depth / 2]) {
      if (!dryConnection(map, lot, { x: lot.x + c * x - s * y, y: lot.y + s * x + c * y }))
        return false
    }
  return true
}

// One shared driveway per group of contiguous lots on the same side.
// Avenues have longer groups to reduce conflicts with through traffic.
function entrances(row: Lot[], road: Road, pitch: number, total: number, out: Driveway[]) {
  const group = road.kind === 'avenue' ? 8 : 5
  for (let first = 0; first < row.length;) {
    let end = first + 1
    while (
      end < row.length &&
      end - first < group &&
      row[end].along - row[end - 1].along < 1.5 * pitch
    )
      end++
    const lot = row[(first + end) >> 1]
    const forward = road.oneWay || lot.side === 1
    out.push({ edge: forward ? road.id : -road.id, x: forward ? lot.along : total - lot.along })
    first = end
  }
}

function hasFrontage(r: Road) {
  return !r.roundabout && roadLevel(r) === 0 && r.kind !== 'highway' && r.kind !== 'ramp'
}

export function usableDriveway(graph: Graph, entry: Driveway) {
  const edge = graph.edges.get(entry.edge)
  return (
    edge &&
    hasFrontage(edge.road) &&
    edge.length >= 32 &&
    entry.x >= 13 &&
    entry.x <= edge.length - 13
  )
}

export type LotRows = Map<number, { zone: number; lot: Lot }[]>
export function streetLots(city: City, previous?: LotRows, reuse?: (road: Road) => boolean) {
  const rows: LotRows = new Map()
  const zones = new SpatialIndex<Zone>(lotCell)
  const frontages = new Map<number, Zone[]>()
  const lots = new Map<number, Lot[]>()
  for (const z of city.zones) {
    lots.set(z.id, [])
    if (z.frontage) {
      if (!frontages.has(z.frontage)) frontages.set(z.frontage, [])
      frontages.get(z.frontage)!.push(z)
    } else zones.insert(z, bounds(z.polygon, zoneMargin))
  }
  const access = new Map<number, Driveway[]>()
  for (const z of city.zones) access.set(z.id, [])
  const roads = new SpatialIndex<Road>(lotCell)
  for (const r of city.roads) if (roadLevel(r) === 0) roads.insert(r, bounds(r.points, roadMargin))
  for (const zones of frontages.values()) zones.sort((a, b) => a.id - b.id)

  function lotsForRoad(r: Road, count: number, frontage: number) {
    const row: { zone: number; lot: Lot }[] = []
    // Cell traversal order can change after an unrelated edit. Give the
    // oldest zone priority wherever two polygons claim the same lot.
    const adjacent = [...zones.within(bounds(r.points))].sort((a, b) => a.id - b.id)
    const others = [...roads.within(bounds(r.points))].filter((road) => road !== r)
    for (let i = 0; i < count; i++) {
      const d = 13 + (i + 0.5) * frontage
      const p = at(r.points, d),
        q = at(r.points, d + 1)
      const angle = Math.atan2(q.y - p.y, q.x - p.x)
      for (const side of [-1, 1]) {
        const nx = -Math.sin(angle) * side,
          ny = Math.cos(angle) * side
        const setback = (r.oneWay ? 1 : 2) * r.lanes * 1.75 + 6
        const probe = { x: p.x + nx * (setback + 12), y: p.y + ny * (setback + 12) }
        if (!dryConnection(city.terrain, p, probe)) continue
        let selected = frontages.get(r.id)?.find((z) => inside(z.polygon, probe))
        if (!selected) {
          let best = 64
          for (const zone of adjacent) {
            if (inside(zone.polygon, probe)) {
              selected = zone
              break
            }
            const delta = project([...zone.polygon, zone.polygon[0]], probe)
            if (delta.distance >= best) continue
            if ((delta.point.x - p.x) * nx + (delta.point.y - p.y) * ny < setback) continue
            if (!dryConnection(city.terrain, p, delta.point)) continue
            best = delta.distance
            selected = zone
          }
        }
        if (!selected) continue
        const id = r.id * 1093 + i * 2 + side / 2 + 0.5
        const depth =
          (selected.use === 'housing' ? 14 : selected.use === 'industry' ? 30 : 22) *
          (1 + hash(id) * 0.65)
        const lot = {
          road: r.id,
          along: d,
          side,
          angle,
          width: frontage * (0.62 + 0.3 * hash(id + 31)),
          depth,
          rank: hash(id + 91),
          x: p.x + nx * (setback + depth / 2),
          y: p.y + ny * (setback + depth / 2),
        }
        if (city.terrain && !dryLot(city.terrain, lot, p)) continue
        if (
          others.some(
            (road) =>
              project(road.points, lot).distance <
              (road.oneWay ? 1 : 2) * road.lanes * 1.75 + Math.min(lot.width, depth) / 2,
          )
        )
          continue
        row.push({ zone: selected.id, lot })
      }
    }
    return row
  }

  for (const r of city.roads) {
    if (!hasFrontage(r)) continue
    const total = length(r.points)
    if (total < 32) continue
    const count = Math.max(1, Math.round((total - 26) / 23))
    const frontage = (total - 26) / count
    const cached = reuse?.(r) ? previous?.get(r.id) : undefined
    const row = cached ?? lotsForRoad(r, count, frontage)
    rows.set(r.id, row)
    const entries = new Map<number, Lot[]>()
    for (const { zone, lot } of row) {
      lots.get(zone)!.push(lot)
      const key = zone * lot.side
      if (!entries.has(key)) entries.set(key, [])
      entries.get(key)!.push(lot)
    }
    if (!r.closed)
      for (const [id, row] of entries) {
        entrances(row, r, frontage, total, access.get(Math.abs(id))!)
      }
  }
  return { lots, access, rows }
}

// Carry a frontage point's distance along the road and its offset from the
// local tangent into the new alignment. Free-standing districts stay fixed.
export function moveFrontage(city: City, road: Road, previous: Point[]) {
  const ratio = length(road.points) / length(previous)
  function heading(line: Point[], d: number) {
    const a = at(line, d - 0.5),
      b = at(line, d + 0.5)
    return Math.atan2(b.y - a.y, b.x - a.x)
  }
  for (const z of city.zones)
    if (z.frontage === road.id) {
      z.polygon = z.polygon.map((p) => {
        const { along, point } = project(previous, p)
        const d = along * ratio
        const angle = heading(road.points, d) - heading(previous, along)
        const q = at(road.points, d),
          c = Math.cos(angle),
          s = Math.sin(angle)
        const x = p.x - point.x,
          y = p.y - point.y
        return { x: q.x + c * x - s * y, y: q.y + s * x + c * y }
      })
    }
}

type Station = Point & { d: number }

function clip(points: Station[], limit: number, after: boolean) {
  const result: Station[] = []
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j],
      b = points[i]
    const p = after ? a.d >= limit : a.d <= limit
    const q = after ? b.d >= limit : b.d <= limit
    if (p !== q) result.push({ ...mix(a, b, (limit - a.d) / (b.d - a.d)), d: limit })
    if (q) result.push(b)
  }
  return result
}

// Cut each street-side block at the new junctions and keep the original ID
// on the largest fragment. Capacity is apportioned by surviving frontage area.
export function splitFrontage(city: City, line: Point[], pieces: Road[], clearance: number) {
  let cursor = 0
  const ranges = pieces.map((road, i) => {
    const span = length(road.points),
      gap = Math.min(clearance, span / 4)
    const from = cursor + (i ? gap : 0)
    cursor += span
    return { road, from, to: cursor - (i + 1 < pieces.length ? gap : 0) }
  })
  const zones = city.zones.filter((z) => z.frontage === pieces[0].id)
  for (const z of zones) {
    const points = z.polygon.map((p) => ({ ...p, d: project(line, p).along }))
    const parts = ranges
      .map(({ road, from, to }) => {
        const polygon = clip(clip(points, from, true), to, false).map(({ x, y }) => ({ x, y }))
        return { frontage: road.id, polygon, size: area(polygon) }
      })
      .filter((p) => p.size > 1)
      .sort((a, b) => b.size - a.size)
      .slice(0, z.capacity)
    if (!parts.length) {
      const c = center(z.polygon)
      z.frontage = pieces.reduce((a, b) =>
        project(a.points, c).distance < project(b.points, c).distance ? a : b,
      ).id
      continue
    }
    const ratio = z.occupied / z.capacity
    let remaining = z.capacity,
      size = parts.reduce((s, p) => s + p.size, 0)
    for (const [i, part] of parts.entries()) {
      const limit = remaining - (parts.length - 1 - i)
      const capacity = Math.min(limit, Math.max(1, Math.round((remaining * part.size) / size)))
      const change = {
        frontage: part.frontage,
        polygon: part.polygon,
        capacity,
        occupied: ratio * capacity,
      }
      if (i)
        city.zones.push({
          ...z,
          ...change,
          hub: undefined,
          splitFrom: z.id,
          id: city.next++,
          policy: structuredClone(z.policy),
        })
      else Object.assign(z, change)
      remaining -= capacity
      size -= part.size
    }
  }
}
