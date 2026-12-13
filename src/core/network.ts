import type { City, Junction, Kind, Point, Road } from './model.ts'
import { classes, roadLevel } from './model.ts'
import { at, distance, length, project } from './geometry.ts'
import { moveFrontage, splitFrontage } from './frontage.ts'

const SNAP = 1
const MIN = 6
export { MIN as minimumRoadLength }
const OVERLAP = 2
const TOO_SHORT = `Roads must be at least ${MIN} m long.`
const TOO_CLOSE = `Junctions must be at least ${MIN} m apart.`

type Options = Partial<
  Pick<Road, 'name' | 'pedestrians' | 'lanes' | 'speed' | 'oneWay' | 'bridge' | 'tunnel'>
>
// A junction on the new road: an existing node, a split of an existing road at pos, or a new node.
type Cut = { along: number; point: Point; node?: number; road?: Road; pos?: number }

export function addRoad(city: City, points: Point[], kind: Kind, options: Options = {}): Road[] {
  return addSections(city, points, kind, options, [])
}

export type Span = { from: number; to: number; coveredFrom: number; coveredTo: number }

export function addSections(
  city: City,
  points: Point[],
  kind: Kind,
  options: Options,
  spans: Span[],
): Road[] {
  const pts: Point[] = []
  for (const p of points)
    if (!pts.length || distance(p, pts[pts.length - 1]) > 1e-6) pts.push({ x: p.x, y: p.y })
  if (pts.length < 2) throw new Error('A road needs at least two distinct points.')
  const closed = pts.length > 2 && distance(pts[0], pts[pts.length - 1]) <= SNAP
  if (closed) pts[pts.length - 1] = pts[0]
  const total = length(pts)
  if (total < MIN) throw new Error(TOO_SHORT)
  if (crossesItself(pts, closed)) throw new Error('A road cannot cross itself.')
  const bridge = !options.tunnel && (options.bridge ?? false)

  const start = endCut(city, pts[0], 0, options.tunnel)
  const end = closed
    ? { ...start, along: total }
    : endCut(city, pts[pts.length - 1], total, options.tunnel)
  const cuts = [start, end]
  const onDeck = (d: number) => spans.some((s) => d > s.from && d < s.to)
  function overpass(d: number) {
    const span = spans.find((s) => d > s.from && d < s.to)
    if (!span) return false
    // Shorten a setback to reach a bank-side junction, but keep enough
    // room between the two approaches for a legal road segment.
    if (d < span.coveredFrom && span.to - d >= MIN) span.from = d
    else if (d > span.coveredTo && d - span.from >= MIN) span.to = d
    else return true
    return false
  }
  if (!bridge && !options.tunnel) {
    for (const r of city.roads)
      if (roadLevel(r) === 0)
        for (const x of crossings(pts, r.points))
          if (!overpass(x.along)) cuts.push(roadCut(city, r, x.pos, x.along, x.point))
    for (const n of city.nodes) {
      const hit = project(pts, n)
      if (
        hit.distance <= SNAP &&
        city.roads.some((r) => roadLevel(r) === 0 && (r.a === n.id || r.b === n.id)) &&
        !overpass(hit.along)
      )
        cuts.push({ along: hit.along, point: { x: n.x, y: n.y }, node: n.id })
    }
  }

  const free = (c: Cut) => (c === start || c === end) && c.node === undefined && !c.road
  const merged: Cut[] = []
  for (const c of cuts.sort((a, b) => a.along - b.along)) {
    const prev = merged[merged.length - 1]
    if (!prev || c.along - prev.along >= MIN) merged.push(c)
    else if (same(prev, c) || free(c)) continue
    else if (free(prev)) merged[merged.length - 1] = c
    else throw new Error(TOO_CLOSE)
  }
  if (merged.length < 2) throw new Error(TOO_SHORT)
  // Where a bank meets a street, use the existing junction as the abutment.
  // Otherwise insert a separate cut on the dry side of the bank.
  for (const span of spans)
    for (const d of [span.from, span.to]) {
      if (
        d <= merged[0].along ||
        d >= merged.at(-1)!.along ||
        merged.some((c) => Math.abs(c.along - d) < MIN)
      )
        continue
      merged.push({ along: d, point: at(pts, d) })
      merged.sort((a, b) => a.along - b.along)
    }

  const groups = new Map<Road, Cut[]>()
  for (const c of merged) if (c.road) groups.set(c.road, [...(groups.get(c.road) ?? []), c])
  const defaults = classes[kind]
  const lanes = (options.lanes ?? defaults.lanes) * ((options.oneWay ?? defaults.oneWay) ? 1 : 2)
  for (const [road, list] of groups) split(city, road, list, lanes * 1.75 + 4)
  for (const c of merged)
    c.node ??=
      merged.find((o) => o.point === c.point && o.node !== undefined)?.node ??
      addNode(city, c.point).id
  for (let i = merged.length - 2; i >= 0; i--)
    if (merged[i].node === merged[i + 1].node) {
      const along = (merged[i].along + merged[i + 1].along) / 2,
        point = at(pts, along)
      merged.splice(i + 1, 0, { along, point, node: addNode(city, point).id })
    }

  return merged.slice(1).map((c, i) => {
    const road: Road = {
      id: city.next++,
      name: options.name ?? '',
      a: merged[i].node!,
      b: c.node!,
      points: slice(pts, merged[i].along, c.along),
      kind,
      lanes: options.lanes ?? defaults.lanes,
      oneWay: options.oneWay ?? defaults.oneWay,
      speed: options.speed ?? defaults.speed,
      ...(options.pedestrians && { pedestrians: options.pedestrians }),
      ...(options.tunnel && { tunnel: true }),
      bridge: bridge || onDeck((merged[i].along + c.along) / 2),
      closed: false,
    }
    pin(city, road)
    if (length(road.points) < MIN) throw new Error(TOO_SHORT)
    if (city.roads.some((r) => roadLevel(r) === roadLevel(road) && overlaps(road, r)))
      throw new Error('The new road would overlap an existing road.')
    city.roads.push(road)
    return road
  })
}

export function changeRoadLevel(city: City, road: Road, level: -1 | 0 | 1) {
  if (roadLevel(road) === level) return
  if (
    city.roads.some(
      (other) =>
        other !== road &&
        roadLevel(other) === level &&
        (overlaps(road, other) || overlaps(other, road)),
    )
  )
    throw new Error('The section would overlap another road at this level.')
  road.bridge = level === 1
  road.tunnel = level === -1
  if (level !== 0) {
    // Keep existing parcels in place and let them find new surface access.
    for (const zone of city.zones) {
      if (zone.frontage !== road.id) continue
      delete zone.frontage
      delete zone.automatic
    }
  }
}

export function removeRoad(city: City, id: number): void {
  const i = city.roads.findIndex((r) => r.id === id)
  if (i < 0) throw new Error('That road no longer exists.')
  const [road] = city.roads.splice(i, 1)
  if (road.corridor && !city.roads.some((r) => r.corridor === road.corridor))
    city.corridors = city.corridors?.filter((group) => group.id !== road.corridor)
  for (const n of [road.a, road.b]) {
    const j = city.nodes.findIndex((x) => x.id === n)
    if (!city.roads.some((r) => r.a === n || r.b === n)) {
      city.nodes.splice(j, 1)
      continue
    }
    const node = city.nodes[j]
    node.banned = node.banned.filter((pair) => !pair.includes(id))
    for (const key of ['noRightOnRed', 'uTurns'] as const) {
      if (!node[key]) continue
      node[key] = node[key].filter((road) => road !== id)
      if (!node[key].length) delete node[key]
    }
    if (node.advanceGreen?.road === id) delete node.advanceGreen
    if (node.priority === id) delete node.priority
    if (node.rules) delete node.rules[id]
    if (node.connectors) {
      delete node.connectors[id]
      for (const exits of Object.values(node.connectors)) delete exits[id]
    }
  }
  city.zones = city.zones.filter((z) => !z.automatic || z.frontage !== id)
  for (const z of city.zones) if (z.frontage === id) delete z.frontage
}

export function moveNode(city: City, id: number, p: Point): void {
  const n = city.nodes.find((x) => x.id === id)
  if (!n) throw new Error('That junction no longer exists.')
  if (city.nodes.some((o) => o !== n && distance(o, p) <= SNAP))
    throw new Error('Junctions cannot be placed on top of each other.')
  const dx = p.x - n.x,
    dy = p.y - n.y
  for (const r of city.roads)
    if (r.a === id || r.b === id) {
      const previous = r.points
      const m = marks(r.points),
        total = m[m.length - 1]
      r.points = r.points.map((q, i) => {
        const w = r.a === id ? 1 - m[i] / total : m[i] / total
        return { x: q.x + dx * w, y: q.y + dy * w }
      })
      r.points[r.a === id ? 0 : r.points.length - 1] = { x: p.x, y: p.y }
      if (length(r.points) < MIN) throw new Error(TOO_SHORT)
      moveFrontage(city, r, previous)
    }
  n.x = p.x
  n.y = p.y
}

export function reverseRoad(road: Road): void {
  ;[road.a, road.b] = [road.b, road.a]
  road.points.reverse()
}

function endCut(city: City, p: Point, along: number, tunnel = false): Cut {
  const n = city.nodes
    .filter((o) => distance(o, p) <= SNAP)
    .sort((a, b) => distance(a, p) - distance(b, p))[0]
  if (n) return { along, point: { x: n.x, y: n.y }, node: n.id }
  let best: { road: Road; hit: ReturnType<typeof project> } | undefined
  for (const road of city.roads) {
    if (road.tunnel && !tunnel) continue
    const hit = project(road.points, p)
    if (
      hit.distance <= SNAP &&
      (!best ||
        hit.distance < best.hit.distance ||
        (hit.distance === best.hit.distance && road.tunnel && !best.road.tunnel))
    )
      best = { road, hit }
  }
  return best
    ? roadCut(city, best.road, best.hit.along, along, best.hit.point)
    : { along, point: p }
}

function roadCut(city: City, road: Road, pos: number, along: number, point: Point): Cut {
  const total = length(road.points)
  if (pos >= MIN && pos <= total - MIN) return { along, point, road, pos }
  const n = node(city, pos < total / 2 ? road.a : road.b)
  return { along, point: { x: n.x, y: n.y }, node: n.id }
}

function same(a: Cut, b: Cut) {
  return (
    (a.node !== undefined && a.node === b.node) ||
    (!!a.road && a.road === b.road && Math.abs(a.pos! - b.pos!) < MIN)
  )
}

export function splitRoad(city: City, id: number, from: 'a' | 'b', metres: number, lanes?: number) {
  const road = city.roads.find((r) => r.id === id)!
  const total = length(road.points)
  if (metres < MIN || total - metres < MIN) throw new Error(TOO_SHORT)
  const pos = from === 'a' ? metres : total - metres
  const point = at(road.points, pos)
  if (city.nodes.some((n) => distance(n, point) <= SNAP)) throw new Error(TOO_CLOSE)
  const pieces = split(city, road, [{ pos, point, along: pos }], 0)
  const selected = pieces[from === 'a' ? 0 : 1]
  if (lanes !== undefined) selected.lanes = lanes
  return selected
}

// Splits road at every cut, keeping its id on the piece at road.a and retargeting references at road.b.
function split(city: City, road: Road, cuts: Cut[], clearance: number) {
  const stops: Cut[] = []
  for (const c of cuts.sort((a, b) => a.pos! - b.pos!)) {
    const last = stops[stops.length - 1]
    if (last && c.pos! - last.pos! < 1e-6) c.node = last.node
    else if (last && c.pos! - last.pos! < MIN) throw new Error(TOO_CLOSE)
    else {
      c.node = addNode(city, c.point).id
      stops.push(c)
    }
  }
  const line = road.points,
    b = road.b,
    pieces = [road]
  road.b = stops[0].node!
  road.points = slice(line, 0, stops[0].pos!)
  stops.forEach((s, i) => {
    const next = stops[i + 1]
    pieces.push({
      ...road,
      id: city.next++,
      a: s.node!,
      b: next ? next.node! : b,
      policy: structuredClone(road.policy),
      points: slice(line, s.pos!, next ? next.pos! : length(line)),
    })
  })
  for (const r of pieces) pin(city, r)
  // Equal-rank approaches retain their order when the far piece gets a new ID.
  city.roads.splice(city.roads.indexOf(road) + 1, 0, ...pieces.slice(1))
  const last = pieces[pieces.length - 1].id,
    far = node(city, b)
  far.banned = far.banned.map(([x, y]): [number, number] => [
    x === road.id ? last : x,
    y === road.id ? last : y,
  ])
  if (far.connectors) {
    for (const entries of [far.connectors, ...Object.values(far.connectors)]) {
      if (entries[road.id]) {
        entries[last] = entries[road.id]
        delete entries[road.id]
      }
    }
  }
  for (const key of ['noRightOnRed', 'uTurns'] as const)
    if (far[key]) far[key] = far[key].map((id) => (id === road.id ? last : id))
  if (far.advanceGreen?.road === road.id) far.advanceGreen.road = last
  if (far.priority === road.id) far.priority = last
  if (far.rules?.[road.id]) {
    far.rules[last] = far.rules[road.id]
    delete far.rules[road.id]
  }
  splitFrontage(city, line, pieces, clearance)
  return pieces
}

function addNode(city: City, p: Point): Junction {
  const n: Junction = {
    id: city.next++,
    x: p.x,
    y: p.y,
    control: 'auto',
    cycle: 60,
    split: 0.5,
    offset: 0,
    banned: [],
  }
  city.nodes.push(n)
  return n
}

function node(city: City, id: number) {
  return city.nodes.find((n) => n.id === id)!
}

function pin(city: City, road: Road) {
  const a = node(city, road.a),
    b = node(city, road.b)
  road.points[0] = { x: a.x, y: a.y }
  road.points[road.points.length - 1] = { x: b.x, y: b.y }
}

function overlaps(road: Road, other: Road) {
  const total = length(road.points)
  return [0.25, 0.5, 0.75].every(
    (f) => project(other.points, at(road.points, f * total)).distance < OVERLAP,
  )
}

function marks(points: Point[]) {
  const out = [0]
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + distance(points[i - 1], points[i]))
  return out
}

export function slice(points: Point[], from: number, to: number): Point[] {
  const m = marks(points),
    out = [at(points, from)]
  for (let i = 1; i < points.length - 1; i++)
    if (m[i] > from + 1e-6 && m[i] < to - 1e-6) out.push({ ...points[i] })
  out.push(at(points, to))
  return out
}

function intersect(p: Point, p2: Point, q: Point, q2: Point): [number, number] | undefined {
  const rx = p2.x - p.x,
    ry = p2.y - p.y,
    sx = q2.x - q.x,
    sy = q2.y - q.y
  // With nearly parallel segments, all three cross products can round to
  // values that suggest a false crossing at the start of both segments.
  const a = rx * sy,
    b = ry * sx,
    d = a - b
  if (Math.abs(d) <= 4 * Number.EPSILON * (Math.abs(a) + Math.abs(b))) return
  const qx = q.x - p.x,
    qy = q.y - p.y
  const t = (qx * sy - qy * sx) / d,
    u = (qx * ry - qy * rx) / d
  const e = 1e-9
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return
  // On nearly parallel lines, both parameters can lie in range even when
  // the projected points disagree by metres. Check both coordinates.
  if (Math.abs(t * rx - u * sx - qx) > 1e-6 || Math.abs(t * ry - u * sy - qy) > 1e-6) return
  return [t, u]
}

function crossings(a: Point[], b: Point[]) {
  const ma = marks(a),
    mb = marks(b),
    out: { along: number; pos: number; point: Point }[] = []
  for (let i = 1; i < a.length; i++)
    for (let j = 1; j < b.length; j++) {
      const t = intersect(a[i - 1], a[i], b[j - 1], b[j])
      if (!t) continue
      const along = ma[i - 1] + t[0] * (ma[i] - ma[i - 1])
      out.push({ along, pos: mb[j - 1] + t[1] * (mb[j] - mb[j - 1]), point: at(a, along) })
    }
  return out
}

function crossesItself(p: Point[], closed: boolean) {
  for (let i = 1; i < p.length; i++)
    for (let j = i + 2; j < p.length; j++)
      if (!(closed && i === 1 && j === p.length - 1) && intersect(p[i - 1], p[i], p[j - 1], p[j]))
        return true
  return false
}
