import { roadLevel } from '../core/model.ts'
import type { City, Junction, Point, Road } from '../core/model.ts'
import { distance, mix, project } from '../core/geometry.ts'
import { profile } from '../terrain/model.ts'

export type Design = { name: string; diameter: number; lanes: 1 | 2; resetTurns?: boolean }
export type Roundabout = {
  next: number
  center: Point
  radius: number
  speed: number
  forks: number
  nodes: Junction[]
  roads: Road[]
  arms: Road[]
}

export class DesignError extends Error {}

export const diameterLimits = { 1: [27, 55], 2: [46, 91] } as const
const tau = 2 * Math.PI
const close = 'The approaches are too close for separate entries and exits. Try a larger diameter.'
const short = 'An approach is too short for the splitter island. Try a smaller diameter.'
const heading = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
const polar = (p: Point, angle: number, r: number) => ({
  x: p.x + Math.cos(angle) * r,
  y: p.y + Math.sin(angle) * r,
})

// Cut each approach where its centreline crosses the splitter circle so
// curved approaches retain their surveyed alignment outside the work area.
function trim(road: Road, center: Junction, radius: number) {
  const points = road.a === center.id ? road.points : road.points.toReversed()
  const i = points.findIndex((q) => distance(center, q) > radius + 1e-6)
  if (i < 1) throw new DesignError(short)
  const a = points[i - 1],
    b = points[i]
  const bearing = heading(a, b)
  const along = (a.x - center.x) * Math.cos(bearing) + (a.y - center.y) * Math.sin(bearing)
  const d = Math.sqrt(along ** 2 + radius ** 2 - distance(center, a) ** 2) - along
  const fork = polar(a, bearing, d)
  const angle = heading(center, fork)
  if (distance(fork, points.at(-1)!) < 6) throw new DesignError(short)
  if (Math.cos(bearing - angle) < 0.75 || project(points.slice(i), center).distance < radius)
    throw new DesignError(
      'An approach bends too sharply near the junction. Adjust the diameter or straighten the approach.',
    )
  return { road, fork, angle, bearing, tail: points.slice(i) }
}

type Arm = ReturnType<typeof trim>
type Anchor = { node: Junction; angle: number }

function spur(arm: Arm, ring: Anchor, entry: boolean) {
  const a = arm.fork,
    b = { x: ring.node.x, y: ring.node.y }
  const handle = distance(a, b) * 0.36
  const side = entry ? -1 : 1
  const skew = Math.sin(arm.bearing - arm.angle)
  const start = polar(a, arm.angle + Math.PI + skew * 0.35 - side * 0.25, handle)
  const end = polar(b, ring.angle + side * (Math.PI / 2 + 0.55), -handle)
  const points = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12,
      mid = mix(start, end, t)
    return mix(mix(mix(a, start, t), mid, t), mix(mid, mix(end, b, t), t), t)
  })
  points[0] = a
  points[12] = b
  return entry ? points : points.reverse()
}

function arc(center: Point, radius: number, from: Anchor, to: Anchor) {
  // On a map with y increasing southwards, angles decrease counterclockwise.
  const sweep = (from.angle - to.angle + tau) % tau
  if (distance(from.node, to.node) < 6) throw new DesignError(close)
  const steps = Math.ceil(sweep / (tau / 60))
  return Array.from({ length: steps + 1 }, (_, i) =>
    polar(center, i === steps ? to.angle : from.angle - (sweep * i) / steps, radius),
  )
}

function checkSite(city: City, center: Junction, forks: number, offset: number) {
  const arms: Arm[] = []
  for (const road of city.roads) {
    if (road.a === center.id || road.b === center.id) {
      if (roadLevel(road) !== 0)
        throw new DesignError(
          `Move the junction clear of the ${road.tunnel ? 'tunnel' : 'bridge'} before conversion.`,
        )
      if (road.roundabout) throw new DesignError('This junction belongs to an existing roundabout.')
      arms.push(trim(road, center, forks))
    } else if (roadLevel(road) === 0 && project(road.points, center).distance < forks + 3) {
      throw new DesignError(`The approaches conflict with road ${road.id}. Try a smaller diameter.`)
    }
  }
  if (arms.length < 3) throw new DesignError('Choose a junction with at least three approaches.')
  arms.sort((a, b) => a.angle - b.angle)
  for (const [i, a] of arms.entries()) {
    const b = arms[(i + 1) % arms.length]
    if ((b.angle - a.angle + tau) % tau < 2 * offset) throw new DesignError(close)
  }
  return arms
}

export function planRoundabout(city: City, id: number, design: Design): Roundabout {
  const center = city.nodes.find((n) => n.id === id)!
  const { diameter, lanes, name } = design
  const [min, max] = diameterLimits[lanes]
  if (diameter < min || diameter > max)
    throw new DesignError(`Choose a diameter of ${min}–${max} m.`)
  if (center.gateway)
    throw new DesignError('Move the external connection to another junction before conversion.')
  if ((center.banned.length || center.connectors) && !design.resetTurns)
    throw new DesignError('Confirm removal of the existing turn restrictions and lane connections.')
  const radius = (diameter - (3.5 * lanes + 1.2)) / 2
  const speed = Math.max(15, Math.round(3.6 * Math.sqrt(2.2 * radius)))
  const forks = diameter / 2 + Math.max(11, diameter * 0.3)
  const offset = Math.min(0.36, (lanes === 1 ? 6.5 : 8) / radius)
  const site = checkSite(city, center, forks, offset)
  const plan: Roundabout = {
    next: city.next,
    center: { x: center.x, y: center.y },
    radius,
    speed,
    forks,
    nodes: [],
    roads: [],
    arms: [],
  }
  const ring: Anchor[] = []
  const junction = (point: Point, entry = false) => {
    const node: Junction = {
      ...point,
      id: plan.next++,
      control: entry ? 'priority' : 'free',
      cycle: 60,
      split: 0.5,
      offset: 0,
      banned: [],
    }
    plan.nodes.push(node)
    return node
  }
  const link = (a: Junction, b: Junction, points: Point[], arm?: Road) => {
    const road: Road = {
      id: plan.next++,
      a: a.id,
      b: b.id,
      points,
      roundabout: id,
      name: arm?.name ?? name,
      kind: arm ? 'ramp' : lanes === 1 ? 'street' : 'avenue',
      lanes: arm ? Math.min(arm.lanes, lanes) : lanes,
      speed: arm ? Math.min(speed, arm.speed) : speed,
      oneWay: true,
      bridge: false,
      closed: false,
    }
    plan.roads.push(road)
    return road
  }
  for (const arm of site) {
    const { road, angle, fork, tail } = arm
    const split = junction(fork)
    const points = [fork, ...tail]
    const trimmed =
      road.a === id
        ? { ...road, a: split.id, points }
        : { ...road, b: split.id, points: points.reverse() }
    plan.arms.push(trimmed)
    function anchor(entry: boolean) {
      const theta = angle + (entry ? -offset : offset)
      const point = { angle: theta, node: junction(polar(center, theta, radius), entry) }
      ring.push(point)
      return point
    }
    let arrival
    if (!road.oneWay || road.b === id) {
      const merge = anchor(true)
      arrival = link(split, merge.node, spur(arm, merge, true), road)
      merge.node.rules = { [arrival.id]: 'yield' }
    }
    if (!road.oneWay || road.a === id) {
      const exit = anchor(false)
      const leave = link(exit.node, split, spur(arm, exit, false), road)
      if (arrival) split.banned.push([leave.id, arrival.id])
    }
  }
  ring.sort((a, b) => b.angle - a.angle)
  for (const [i, from] of ring.entries()) {
    const to = ring[(i + 1) % ring.length]
    const segment = link(from.node, to.node, arc(center, radius, from, to))
    if (to.node.rules) {
      to.node.priority = segment.id
      to.node.rules[segment.id] = 'priority'
    }
  }
  if (city.terrain && plan.roads.some((r) => profile(city.terrain, r.points)?.water))
    throw new DesignError(
      'The new roads would cross water. Adjust the diameter or move the junction.',
    )
  // Retain a usable destination for active trips addressed to the old centre.
  const retained = ring.find((a) => a.node.rules)?.node ?? ring[0].node
  for (const road of plan.roads) {
    if (road.a === retained.id) road.a = id
    if (road.b === retained.id) road.b = id
  }
  retained.id = id
  retained.name = center.name
  return plan
}

export function convertRoundabout(city: City, id: number, design: Design) {
  const plan = planRoundabout(city, id, design)
  const arms = new Map(plan.arms.map((arm) => [arm.id, arm]))
  city.next = plan.next
  city.nodes = city.nodes.filter((n) => n.id !== id).concat(plan.nodes)
  city.roads = city.roads.map((r) => arms.get(r.id) ?? r).concat(plan.roads)
  return plan
}
