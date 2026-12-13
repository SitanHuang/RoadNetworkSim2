import { sameLine } from './layout-changes.ts'
import { roadLevel } from './model.ts'
import { compileConnections } from '../junctions/connections.ts'
import { applyAdvanceGreen } from '../junctions/advance-green.ts'
import { reverseRamp } from './ramps.ts'
import { alignment } from './alignment.ts'
import { profile } from '../terrain/model.ts'
import type { RoadProfile } from '../terrain/model.ts'
import type { Phase } from '../junctions/actuated.ts'
import { controlWait, penalty } from '../junctions/movements.ts'
export { redDuration, rightOnRed, turn } from '../junctions/movements.ts'
import { applyRules, clearance } from '../junctions/control.ts'
import { bits, restricted, rules } from './vehicles.ts'
import type { VehicleKind, PolicyRule } from './model.ts'
import { Search } from './search.ts'
import { length } from './geometry.ts'
import type { City, Junction, Road } from './model.ts'

export interface Edge {
  interchange?: boolean
  arrival: number
  departure: number
  disruption: number
  forbidden: number
  index: number
  id: number
  road: Road
  from: Junction
  to: Junction
  length: number
  seconds: number
  profile?: RoadProfile
  alignment?: ReturnType<typeof alignment>['alignment']
  setback: number
  limit: number
  start: number
  end: number
  control: Exclude<Junction['control'], 'auto'>
  phase?: Phase
  greenDelay?: number
  controlWait: number
  primary: boolean
  delay: number
  fork?: Edge
  connections: Map<number, number[]>
  next: Edge[]
  penalty: number[]
}

function angle(road: Road, reverse: boolean) {
  const p = road.points
  const first = reverse ? p.at(-1)! : p[0],
    second = reverse ? p.at(-2)! : p[1]
  return Math.atan2(second.y - first.y, second.x - first.x)
}

// A queue can straddle a cut in an uninterrupted road. Check for other
// approaches on both sides since a third arm can carry only outbound traffic.
export function entryBoundary(graph: Graph, edge: Edge) {
  const id = edge.from.id
  const incoming = graph.incoming.get(id)!
  if (edge.from.uTurns?.length && incoming.some((e) => e.next.some((exit) => exit.road === e.road)))
    return 'junction'
  const approach = incoming.find((e) => e.road !== edge.road)
  if (!approach || approach.control !== 'free') return 'junction'
  const other = (e: Edge) => e.road !== edge.road && e.road !== approach.road
  if (incoming.some(other) || graph.outgoing.get(id)!.some(other)) return 'junction'
  return approach.road.lanes === edge.road.lanes ? 'section' : 'lanes'
}

export function green(edge: Edge, time: number) {
  if (edge.control !== 'signal') return true
  if (edge.phase) return edge.phase.clearing === undefined && edge.phase.main === edge.primary
  const { cycle, split, offset } = edge.to
  const phase = (time + offset) % cycle
  const delay = edge.greenDelay ?? 0
  return edge.primary
    ? phase >= delay && phase < cycle * split - clearance
    : phase >= cycle * split + delay && phase < cycle - clearance
}

function setback(edge: Edge, arms: Road[]) {
  if (arms.length < 3 || edge.road.roundabout) return 2
  let depth = 0
  for (const road of arms) {
    if (road === edge.road) continue
    const sine = Math.abs(Math.sin(angle(road, road.b === edge.to.id) - edge.end))
    const terminal = edge.road.kind === 'ramp' && (road.kind === 'street' || road.kind === 'avenue')
    if (sine < (terminal ? 0.1 : 0.3)) continue
    const halfWidth = road.lanes * (road.oneWay ? 1.75 : 3.5) + 0.6
    depth = Math.max(depth, halfWidth / sine)
  }
  return depth ? Math.min(depth + 4, edge.length * 0.45) : 2
}

// Each arrival direction is a separate state since a turn may be prohibited
// from one approach but allowed from another.
export class Graph {
  nodes = new Map<number, Junction>()
  edges = new Map<number, Edge>()
  outgoing = new Map<number, Edge[]>()
  incoming = new Map<number, Edge[]>()
  private cache = new Map<string, number[] | undefined>()
  private policies: Map<number, PolicyRule[]>
  private hour = -1
  private prepared?: Search
  private get search() {
    return (this.prepared ??= new Search(this))
  }
  get landmarkCount() {
    return this.search.count
  }
  get hasAccessRules() {
    return this.policies.size > 0
  }

  constructor(city: City, previous?: Graph) {
    const arms = new Map<number, Road[]>()
    for (const n of city.nodes) {
      this.nodes.set(n.id, n)
      this.outgoing.set(n.id, [])
      this.incoming.set(n.id, [])
      arms.set(n.id, [])
    }
    for (const road of city.roads) {
      if (road.closed) continue
      arms.get(road.a)!.push(road)
      arms.get(road.b)!.push(road)
      const total = length(road.points)
      const old = previous?.edges.get(road.id)
      const sameShape =
        old && roadLevel(old.road) === roadLevel(road) && sameLine(old.road.points, road.points)
      const grade = sameShape
        ? old.profile
        : profile(city.terrain, road.points, roadLevel(road) !== 0)
      for (const reverse of road.oneWay ? [false] : [false, true]) {
        const from = this.nodes.get(reverse ? road.b : road.a)!
        const to = this.nodes.get(reverse ? road.a : road.b)!
        const prior =
          sameShape && old.road.speed === road.speed
            ? previous?.edges.get(reverse ? -road.id : road.id)
            : undefined
        const edge: Edge = {
          arrival: 0,
          departure: 0,
          index: this.edges.size,
          forbidden: 0,
          disruption: 0,
          id: reverse ? -road.id : road.id,
          road,
          from,
          to,
          length: total,
          profile: grade,
          ...(prior
            ? { seconds: prior.seconds, alignment: prior.alignment }
            : alignment(road, total, reverse, grade)),
          setback: 2,
          limit: road.speed / 3.6,
          start: angle(road, reverse),
          end: angle(road, !reverse) + Math.PI,
          control: 'free',
          controlWait: 0,
          primary: true,
          delay: 0,
          connections: new Map(),
          next: [],
          penalty: [],
        }
        this.edges.set(edge.id, edge)
        this.outgoing.get(from.id)!.push(edge)
        this.incoming.get(to.id)!.push(edge)
      }
    }
    for (const [id, incoming] of this.incoming) {
      const node = this.nodes.get(id)!
      const roads = arms.get(id)!
      if (!roads.length) continue
      const sorted = roads.slice().sort((a, b) => angle(a, a.b === id) - angle(b, b.b === id))
      for (const e of incoming) e.arrival = 2 * sorted.indexOf(e.road)
      for (const e of this.outgoing.get(id)!) e.departure = 2 * sorted.indexOf(e.road) + 1
      const main =
        roads.find((r) => r.id === node.priority) ??
        roads.reduce((a, b) => (a.lanes * a.speed >= b.lanes * b.speed ? a : b))
      const automatic =
        roads.length < 3
          ? 'free'
          : main.kind === 'highway' || roads.length === 3
            ? 'priority'
            : 'signal'
      const control = node.control === 'auto' ? automatic : node.control
      const axis = angle(main, main.b === id)
      // Only a grade-separated connector can cross the opposite
      // carriageway without competing for its lanes.
      const interchange =
        roads.length > 2 &&
        roads.filter((r) => r.kind === 'highway').length === 2 &&
        roads.every(
          (r) => r.kind === 'highway' || (r.kind === 'ramp' && r.oneWay && roadLevel(r) !== 0),
        )
      // At skew crossings a 45° threshold can give all four approaches the
      // same green. Pair opposite arms in clockwise order, including one-ways.
      const opposite =
        control === 'signal' && roads.length === 4
          ? sorted[(sorted.indexOf(main) + 2) % 4]
          : undefined
      for (const edge of incoming) {
        if (interchange) edge.interchange = true
        edge.control = control
        edge.primary = opposite
          ? edge.road === main || edge.road === opposite
          : Math.abs(Math.cos(edge.end - axis)) > Math.SQRT1_2
        edge.setback = setback(edge, roads)
        applyRules(edge)
      }
      if (control === 'signal' && node.advanceGreen && !node.actuated)
        applyAdvanceGreen(incoming, node.advanceGreen.road, node.advanceGreen.seconds)
      for (const edge of incoming) {
        edge.controlWait = controlWait(edge)
        for (const exit of this.outgoing.get(id)!) {
          if (
            (edge.road === exit.road && !node.uTurns?.includes(edge.road.id)) ||
            reverseRamp(edge, exit) ||
            node.banned.some(([a, b]) => a === edge.road.id && b === exit.road.id)
          )
            continue
          edge.next.push(exit)
        }
        compileConnections(edge)
        if (node.uTurns?.length && edge.next.some((exit) => exit.road === edge.road))
          edge.setback = Math.max(edge.setback, Math.min(5, edge.length * 0.45))
        for (const exit of edge.next) edge.penalty.push(penalty(edge, exit))
      }
    }
    this.policies = rules(city)
    this.setHour(0)
  }

  setHour(hour: number) {
    if (hour === this.hour || !this.policies.size) return false
    this.hour = hour
    for (const [id, rules] of this.policies) {
      let mask = 0
      for (const rule of rules)
        if (restricted(rule, hour)) for (const kind of rule.exclude) mask |= bits[kind]
      for (const direction of [id, -id]) {
        const edge = this.edges.get(direction)
        if (edge) edge.forbidden = mask
      }
    }
    this.refresh()
    return true
  }

  refresh() {
    this.cache.clear()
    this.prepared?.invalidate()
  }

  route(
    origin: number,
    target: number,
    profile = 0,
    approach = 0,
    last = 0,
    vehicle: VehicleKind = 'car',
    perception = 0,
    lane = -1,
  ): number[] | undefined {
    if (origin === target && !last) return []
    const key =
      origin +
      '/' +
      target +
      '/' +
      profile +
      '/' +
      approach +
      '/' +
      last +
      '/' +
      vehicle +
      '/' +
      perception +
      '/' +
      lane
    if (!this.cache.has(key))
      this.cache.set(
        key,
        this.search.find(origin, target, profile, approach, last, bits[vehicle], perception, lane),
      )
    return this.cache.get(key)
  }
}
