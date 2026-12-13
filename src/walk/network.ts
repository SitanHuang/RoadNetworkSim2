import { hasSidewalks, roadLevel } from '../core/model.ts'
import type { City, Point, Road, Zone } from '../core/model.ts'
import type { Driveway } from '../core/frontage.ts'
import { at, center, distance, inside, length, mix, project } from '../core/geometry.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { OpenSet } from '../core/search.ts'
import { dryConnection } from '../terrain/model.ts'
import type { WalkRoute } from './model.ts'

type Segment = { a: Point; b: Point }
type Vertex = { id: number; p: Point; links: { to: Vertex; metres: number }[] }
type Link = { a: Vertex; b: Vertex }
type Anchor = { link: Link; point: Point; gap: number }
type Arm = {
  edge: number
  angle: number
  width: number
  trim: number
  left?: Vertex
  right?: Vertex
}

export const speed = 1.35
const width = (road: Road) => (road.oneWay ? 1 : 2) * road.lanes * 1.75 + 1.5

function route(path: Point[]): WalkRoute {
  const points = path.filter((p, i) => !i || p.x !== path[i - 1].x || p.y !== path[i - 1].y)
  const metres = length(points)
  return { points, metres, seconds: metres / speed }
}

function side(p: Point, q: Point, r: Point) {
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
}

function intersects(a: Point, b: Point, c: Point, d: Point) {
  const separated = (x: number, y: number, u: number, v: number) =>
    Math.max(x, y) < Math.min(u, v) || Math.max(u, v) < Math.min(x, y)
  return (
    !separated(a.x, b.x, c.x, d.x) &&
    !separated(a.y, b.y, c.y, d.y) &&
    side(a, b, c) * side(a, b, d) <= 0 &&
    side(c, d, a) * side(c, d, b) <= 0
  )
}

function join(a: Vertex, b: Vertex) {
  if (a === b) return
  const metres = distance(a.p, b.p)
  a.links.push({ to: b, metres })
  b.links.push({ to: a, metres })
}

function tangent(a: Point, b: Point) {
  return Math.atan2(b.y - a.y, b.x - a.x)
}

function offset(p: Point, angle: number, metres: number) {
  return { x: p.x - Math.sin(angle) * metres, y: p.y + Math.cos(angle) * metres }
}

// Offset both sides independently. The bisector meets both kerb lines at a
// bend, with a limit on the extension at sharp bends in imported maps.
function curb(line: Point[], start: number, end: number, lateral: number) {
  const points = [at(line, start)]
  let along = 0
  for (let i = 1; i < line.length - 1; i++) {
    along += distance(line[i - 1], line[i])
    if (along > start + 0.01 && along < end - 0.01) points.push(line[i])
  }
  points.push(at(line, end))
  return points.map((p, i) => {
    if (!i) return offset(p, tangent(p, points[1]), lateral)
    const heading = tangent(points[i - 1], p)
    if (i === points.length - 1) return offset(p, heading, lateral)
    const turn = tangent(p, points[i + 1]) - heading
    const half = Math.atan2(Math.sin(turn), Math.cos(turn)) / 2
    return offset(p, heading + half, lateral / Math.max(0.5, Math.cos(half)))
  })
}

// Distance along each approach to the intersection of the two curb lines.
// A negative distance marks the outside of a bend.
function corner(a: Arm, b: Arm) {
  const angle = b.angle - a.angle,
    s = Math.sin(angle)
  if (Math.abs(s) < 0.05) return
  return [(b.width + a.width * Math.cos(angle)) / s, (a.width + b.width * Math.cos(angle)) / s]
}

export class WalkNetwork {
  private city: City
  private roads?: Map<number, Road>
  private barriers?: SpatialIndex<Segment & { width: number; road: number }>
  private streets = new SpatialIndex<Segment>(100)
  private index = new SpatialIndex<Link>(100)
  private entrances = new Map<string, Anchor[]>()
  private nodes: Vertex[] = []
  private stripes: (Segment & { arm: number })[] = []
  private open?: OpenSet

  constructor(city: City) {
    this.city = city
  }

  get crossings() {
    this.open ??= this.build()
    return this.stripes
  }

  doorway(door: Driveway): Point | undefined {
    this.roads ??= new Map(this.city.roads.map((r) => [r.id, r]))
    const r = this.roads.get(Math.abs(door.edge))
    if (!r) return
    const d = door.edge > 0 ? door.x : length(r.points) - door.x
    const p = at(r.points, d),
      angle = tangent(at(r.points, d - 0.5), at(r.points, d + 0.5))
    const q = offset(p, angle, width(r) * Math.sign(door.edge))
    return this.clear(p, q, r.id) ? q : p
  }

  // Routes already follow the selected side, including reversed egress trips.
  sidewalk(walk: WalkRoute) {
    return walk
  }

  clear(a: Point, b: Point, drivewayRoad?: number) {
    if (!dryConnection(this.city.terrain, a, b)) return false
    if (!this.barriers) {
      this.barriers = new SpatialIndex(160)
      for (const r of this.city.roads)
        if (roadLevel(r) === 0 && !hasSidewalks(r)) {
          for (let i = 1; i < r.points.length; i++) {
            const a = r.points[i - 1],
              b = r.points[i]
            this.barriers.insert({ a, b, road: r.id, width: width(r) }, bounds([a, b], width(r)))
          }
        }
    }
    for (const wall of this.barriers.within(bounds([a, b])))
      if (wall.road !== drivewayRoad && intersects(a, b, wall.a, wall.b)) return false
    return true
  }

  // A drawn footpath can establish a crossing. An inferred connector cannot.
  // Public transport entrances sometimes lie on a street centreline, so allow
  // an endpoint to touch it while ruling out walks along the centreline.
  private connector(a: Point, b: Point, access = false) {
    if (!this.clear(a, b)) return false
    for (const { a: c, b: d } of this.streets.within(bounds([a, b]))) {
      if (!intersects(a, b, c, d)) continue
      if (!access) return false
      const start = side(c, d, a),
        end = side(c, d, b)
      if (start * end < 0 || (start === 0 && end === 0 && distance(a, b) > 0)) return false
    }
    return true
  }

  // A direct walk over open land must not substitute for a missing sidewalk
  // along a restricted carriageway. Explicit footpaths remain usable.
  private openGround(a: Point, b: Point, access = false) {
    if (!this.connector(a, b, access)) return false
    for (const wall of this.barriers!.within(bounds([a, b]))) {
      if (
        project([wall.a, wall.b], a).distance <= wall.width ||
        project([wall.a, wall.b], b).distance <= wall.width ||
        project([a, b], wall.a).distance <= wall.width ||
        project([a, b], wall.b).distance <= wall.width
      )
        return false
    }
    return true
  }

  private nearby(p: Point, radius: number) {
    const anchors: Anchor[] = []
    let nearest = radius
    for (const link of this.index.within(bounds([p], radius))) {
      const { a, b } = link
      const point = a === b ? a.p : project([a.p, b.p], p).point
      const gap = distance(p, point)
      if (gap > nearest + 0.01 || gap > radius || !this.connector(p, point, true)) continue
      nearest = Math.min(gap, nearest)
      anchors.push({ link, point, gap })
    }
    return anchors.filter((a) => a.gap <= nearest + 0.01)
  }

  private access(p: Point) {
    const key = p.x + ',' + p.y
    const cached = this.entrances.get(key)
    if (cached) return cached
    const anchors = this.nearby(p, 100)
    if (this.entrances.size >= 8192) this.entrances.clear()
    this.entrances.set(key, anchors)
    return anchors
  }

  private vertex(p: Point) {
    const node: Vertex = { id: this.nodes.length, p, links: [] }
    this.nodes.push(node)
    return node
  }

  private connect(a: Vertex, b: Vertex) {
    if (!this.clear(a.p, b.p)) return
    join(a, b)
    this.index.insert({ a, b }, bounds([a.p, b.p]))
  }

  private strand(points: Point[], bridge: boolean) {
    const first = this.vertex(points[0])
    let previous = first
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]
      const count = bridge ? 1 : Math.max(1, Math.ceil(distance(a, b) / 40))
      for (let j = 1; j <= count; j++) {
        const node = this.vertex(j === count ? b : mix(a, b, j / count))
        if (bridge) join(previous, node)
        else this.connect(previous, node)
        previous = node
      }
    }
    if (bridge) for (const v of [first, previous]) this.index.insert({ a: v, b: v }, bounds([v.p]))
    return [first, previous]
  }

  private build() {
    const junctions = new Map<number, Arm[]>()
    function arm(id: number, p: Point, q: Point, r: Road) {
      const entry: Arm = {
        edge: id === r.b ? r.id : -r.id,
        angle: tangent(p, q),
        width: width(r),
        trim: 0,
      }
      if (!junctions.has(id)) junctions.set(id, [])
      junctions.get(id)!.push(entry)
      return entry
    }
    const streets = []
    for (const r of this.city.roads) {
      const p = r.points
      const a = arm(r.a, p[0], p[1], r),
        b = arm(r.b, p.at(-1)!, p.at(-2)!, r)
      // A limited-access arm sets back neighbouring crossings and breaks
      // the circuit of sidewalks. No sidewalk continues along that arm.
      if (!hasSidewalks(r)) continue
      streets.push({ r, a, b })
      if (!r.bridge)
        for (let i = 1; i < p.length; i++)
          this.streets.insert({ a: p[i - 1], b: p[i] }, bounds([p[i - 1], p[i]]))
    }

    for (const arms of junctions.values()) {
      if (arms.length < 2) continue
      arms.sort((a, b) => a.angle - b.angle)
      for (const [i, a] of arms.entries()) {
        const b = arms[(i + 1) % arms.length]
        const [x, y] = corner(a, b) ?? [0, 0]
        a.trim = Math.max(a.trim, 2, x)
        b.trim = Math.max(b.trim, 2, y)
      }
    }
    for (const { r, a, b } of streets) {
      const total = length(r.points)
      a.trim = Math.min(a.trim, 30, total * 0.4)
      b.trim = Math.min(b.trim, 30, total * 0.4)
      const left = this.strand(curb(r.points, a.trim, total - b.trim, -a.width), r.bridge)
      const right = this.strand(curb(r.points, a.trim, total - b.trim, a.width), r.bridge)
      a.left = left[0]
      a.right = right[0]
      b.left = right[1]
      b.right = left[1]
    }

    for (const arms of junctions.values())
      for (const [i, arm] of arms.entries()) {
        const from = arm.left,
          to = arm.right
        if (!from || !to) continue
        if (this.clear(from.p, to.p)) {
          join(from, to)
          if (arms.length > 1) this.stripes.push({ arm: arm.edge, a: from.p, b: to.p })
        }
        if (arms.length === 1) continue
        const next = arms[(i + 1) % arms.length]
        const across = next.left
        if (!across) continue
        const turn = corner(arm, next)
        if (turn && turn[0] < 0 && turn[1] < 0) {
          const d = Math.max(-2 * arm.width, turn[0]) - arm.trim
          const p = { x: to.p.x + d * Math.cos(arm.angle), y: to.p.y + d * Math.sin(arm.angle) }
          const tip = this.vertex(p)
          this.connect(to, tip)
          this.connect(tip, across)
        } else this.connect(to, across)
      }

    for (const path of this.city.walk?.paths ?? []) {
      const ends = path.points.map((p, i) =>
        i === 0 || i === path.points.length - 1 ? this.nearby(p, 35) : [],
      )
      const [first, last] = this.strand(path.points, path.bridge)
      for (const [node, anchors] of [
        [first, ends[0]],
        [last, ends.at(-1)!],
      ] as const)
        for (const { link, point } of anchors) {
          const target = this.vertex(point)
          join(node, target)
          join(target, link.a)
          join(target, link.b)
        }
    }
    return new OpenSet(this.nodes.length)
  }

  approachPoint(zone: Zone | Point, stop: Point): Point {
    if (!('polygon' in zone)) return zone
    const p = zone.polygon
    const end = inside(p, stop) ? stop : project([...p, p[0]], stop).point
    return mix(center(p), end, 0.75)
  }

  approach(zone: Zone | Point, stop: Point, limit: number): WalkRoute | undefined {
    return this.route(this.approachPoint(zone, stop), stop, limit)
  }

  // Distances to the nearest destination are computed once for the whole
  // catchment. Only reached vertices are retained so the heap can be reused.
  distancesTo(destinations: Point[], limit: number) {
    const open = (this.open ??= this.build())
    open.reset()
    const distances = new Map<number, number>()
    const ends = destinations.map((p) => ({ p, anchors: this.access(p) }))
    for (const { anchors } of ends)
      for (const { link, gap, point } of anchors)
        for (const v of [link.a, link.b]) {
          const cost = gap + distance(point, v.p)
          if (cost <= limit && cost < open.cost[v.id]) open.offer(v.id, cost, 0, -1)
        }
    while (open.size) {
      const id = open.pop()
      const cost = open.cost[id]
      distances.set(id, cost)
      for (const { to, metres } of this.nodes[id].links) {
        const next = cost + metres
        if (next <= limit && next < open.cost[to.id]) open.offer(to.id, next, 0, id)
      }
    }
    const area = bounds(destinations, limit)
    return (start: Point) => {
      if (
        start.x < area.left ||
        start.x > area.right ||
        start.y < area.top ||
        start.y > area.bottom
      )
        return Infinity
      let best = Infinity
      const starts = this.access(start)
      for (const { link, gap, point } of starts)
        for (const v of [link.a, link.b]) {
          const remaining = distances.get(v.id)
          if (remaining !== undefined) best = Math.min(best, gap + distance(point, v.p) + remaining)
        }
      // As in route(), a connector or part of a shared link can be shorter
      // than any route through a vertex.
      for (const { p, anchors } of ends) {
        const gap = distance(start, p)
        if (gap > limit || gap >= best) continue
        if (!gap) return 0
        if (!starts.length || !anchors.length) {
          if (this.openGround(start, p, true)) best = gap
          continue
        }
        if (gap <= 120 && starts[0].gap > 1 && anchors[0].gap > 1 && this.openGround(start, p))
          best = gap
        for (const entry of starts)
          for (const exit of anchors)
            if (entry.link === exit.link)
              best = Math.min(best, entry.gap + distance(entry.point, exit.point) + exit.gap)
      }
      return best <= limit ? best : Infinity
    }
  }

  route(a: Point, b: Point, limit: number): WalkRoute | undefined {
    const gap = distance(a, b)
    if (gap > limit) return
    if (!gap) return route([a, b])
    const open = (this.open ??= this.build())
    const entrances = this.access(a),
      exits = this.access(b)
    if (!entrances.length || !exits.length)
      return this.openGround(a, b, true) ? route([a, b]) : undefined
    if (gap <= 120 && entrances[0].gap > 1 && exits[0].gap > 1 && this.openGround(a, b))
      return route([a, b])

    // Origins and destinations can lie partway along the same link. Their
    // direct distance along it competes with routes through the end vertices.
    open.reset()
    const starts = new Map<number, Point>()
    const targets = new Map<number, { cost: number; point: Point }>()
    let best = limit,
      end = -1
    let shared: Point[] | undefined
    for (const start of entrances) {
      const { link, point, gap } = start
      for (const exit of exits)
        if (exit.link === link) {
          const cost = gap + distance(point, exit.point) + exit.gap
          if (cost <= best) {
            best = cost
            shared = [a, point, exit.point, b]
          }
        }
      for (const v of [link.a, link.b]) {
        const cost = gap + distance(point, v.p)
        if (cost < open.cost[v.id]) {
          starts.set(v.id, point)
          open.offer(v.id, cost, distance(v.p, b), -1)
        }
      }
    }
    for (const { link, point, gap } of exits)
      for (const v of [link.a, link.b]) {
        const cost = gap + distance(point, v.p)
        if (cost < (targets.get(v.id)?.cost ?? Infinity)) targets.set(v.id, { cost, point })
      }
    while (open.size) {
      const id = open.pop(),
        current = this.nodes[id],
        cost = open.cost[id]
      if (cost + distance(current.p, b) > best) break
      const result = cost + (targets.get(id)?.cost ?? Infinity)
      if (result < best || (result === best && !shared)) {
        best = result
        end = id
      }
      for (const { to, metres } of current.links) {
        const next = cost + metres
        if (next < open.cost[to.id] && next <= best) open.offer(to.id, next, distance(to.p, b), id)
      }
    }
    if (end < 0) return shared && route(shared)
    const points = [b, targets.get(end)!.point]
    for (let i = end; i !== -1; i = open.parent[i]) {
      points.push(this.nodes[i].p)
      if (open.parent[i] === -1) points.push(starts.get(i)!)
    }
    points.push(a)
    return route(points.reverse())
  }
}
