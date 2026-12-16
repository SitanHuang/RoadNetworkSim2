import type { Graph, Edge } from '../core/routes.ts'
import { bits } from '../core/vehicles.ts'
import type { City, PolicyRule, Road, RoadCorridor, RoadDefaults } from '../core/model.ts'

export type Chain = { ids: number[]; nodes: number[] }

function bearing(road: Road, node: number) {
  const p = road.points
  const a = node === road.a ? p[0] : p.at(-1)!
  const b = node === road.a ? p[1] : p.at(-2)!
  return Math.atan2(b.y - a.y, b.x - a.x)
}

export function continuation(
  current: Road,
  node: number,
  options: Road[],
  seen: Set<number>,
  purpose: 'name' | 'corridor',
) {
  const angle = bearing(current, node)
  let next: Road | undefined,
    best = 0.75
  for (const road of options) {
    if (seen.has(road.id)) continue
    if (current.oneWay && road.oneWay && (current.a === node) === (road.a === node)) continue
    const straight = -Math.cos(bearing(road, node) - angle)
    const same = !!road.name && road.name === current.name
    // An existing expressway can be edited around a corner. A new road
    // on a different axis should still receive its own name.
    const bend = purpose === 'corridor' && options.length === 2 && (same || road.kind === 'highway')
    const score = straight + (same ? 0.1 : 0)
    if (score > best || (bend && straight >= -0.01)) {
      next = road
      best = score
    }
  }
  return next
}

// The physical alignment remains editable through closures and turn bans.
// Walk each end separately so a fork cannot add both branches.
export function roadChain(city: City, anchor: Road): Chain {
  if (anchor.roundabout) throw new Error('Roundabout links cannot be edited as a corridor.')
  const arms = new Map<number, Road[]>()
  for (const road of city.roads) {
    if (road.kind !== anchor.kind || road.roundabout) continue
    for (const id of [road.a, road.b]) {
      if (!arms.has(id)) arms.set(id, [])
      arms.get(id)!.push(road)
    }
  }
  const seen = new Set([anchor.id])
  function extend(node: number, stop: number) {
    const ids: number[] = [],
      nodes: number[] = []
    let current = anchor
    while (node !== stop) {
      const next = continuation(current, node, arms.get(node)!, seen, 'corridor')
      if (!next) break
      seen.add(next.id)
      ids.push(next.id)
      node = next.a === node ? next.b : next.a
      nodes.push(node)
      current = next
    }
    return { ids, nodes }
  }
  const after = extend(anchor.b, anchor.a)
  const before =
    after.nodes.at(-1) === anchor.a ? { ids: [], nodes: [] } : extend(anchor.a, anchor.b)
  return {
    ids: [...before.ids.reverse(), anchor.id, ...after.ids],
    nodes: [...before.nodes.reverse(), anchor.a, anchor.b, ...after.nodes],
  }
}

export function stretch(chain: Chain, from: number, to: number) {
  const { ids, nodes } = chain
  const a = nodes.indexOf(from),
    b = nodes.indexOf(to)
  if (a < 0 || b < 0 || a === b) return []
  if (nodes[0] === nodes.at(-1) && a > b) return [...ids.slice(a), ...ids.slice(0, b)]
  return ids.slice(Math.min(a, b), Math.max(a, b))
}

export function namedRoads(city: City, anchor: Road) {
  const name = anchor.name.trim()
  if (!name) return []
  return city.roads
    .filter(
      (r) =>
        !r.roundabout && r.name.trim() === name && (r.kind === 'ramp') === (anchor.kind === 'ramp'),
    )
    .map((r) => r.id)
}

export function corridorFor(city: City, id: number) {
  if (!city.corridors?.length) return
  const key = city.roads.find((r) => r.id === id)?.corridor
  return city.corridors.find((group) => group.id === key)
}

function sameAccess(a?: PolicyRule | null, b?: PolicyRule | null) {
  if (!a || !b) return !a && !b
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.exclude.length === b.exclude.length &&
    a.exclude.every((v) => b.exclude.includes(v))
  )
}

export function exceptions(road: Road, group: RoadCorridor) {
  const defaults = group.defaults
  return (['speed', 'lanes', 'policy', 'pedestrians'] as const).filter(
    (key) =>
      defaults[key] !== undefined &&
      (key === 'policy'
        ? !sameAccess(road.policy, defaults.policy)
        : key === 'pedestrians'
          ? (road.pedestrians ?? 'auto') !== defaults.pedestrians
          : road[key] !== defaults[key]),
  )
}

export function sharedDefaults(roads: Road[]): RoadDefaults {
  const first = roads[0]
  const settings: RoadDefaults = {}
  if (!first) return settings
  for (const key of ['speed', 'lanes'] as const)
    if (roads.every((r) => r[key] === first[key])) settings[key] = first[key]
  const pedestrians = first.pedestrians ?? 'auto'
  if (roads.every((r) => (r.pedestrians ?? 'auto') === pedestrians))
    settings.pedestrians = pedestrians
  if (roads.every((r) => sameAccess(r.policy, first.policy)))
    settings.policy = structuredClone(first.policy ?? null)
  return settings
}

export function disband(city: City, id: number) {
  for (const r of city.roads) if (r.corridor === id) delete r.corridor
  city.corridors = city.corridors?.filter((g) => g.id !== id)
}

type Membership = { id?: number; name: string; keep?: boolean }

// Values are resolved at edit time so the simulation reads the section
// directly. A value that differs from a saved default is a local exception.
export function applyRoadEdit(
  city: City,
  ids: Set<number>,
  patch: RoadDefaults,
  save?: Membership,
) {
  const roads = city.roads.filter((r) => ids.has(r.id))
  if (!roads.length) throw new Error('Select at least one section.')
  const prior = city.corridors?.find((g) => g.id === save?.id)
  const members = new Set(prior ? roads.filter((r) => r.corridor === prior.id) : [])
  let group: RoadCorridor | undefined
  if (save) {
    const name = save.name.trim()
    if (!name) throw new Error('Enter a corridor name.')
    const other = roads.find((r) => r.corridor && r.corridor !== save.id)
    if (other)
      throw new Error(
        'Road ' +
          other.id +
          ' already belongs to ' +
          corridorFor(city, other.id)!.name +
          '. Remove it from that corridor first.',
      )
    const groups = (city.corridors ??= [])
    const id = prior?.id ?? groups.reduce((next, g) => Math.max(next, g.id + 1), 1)
    group = {
      id,
      name,
      defaults: { ...(prior?.defaults ?? sharedDefaults(roads)), ...structuredClone(patch) },
    }
    if (prior) disband(city, prior.id)
    city.corridors!.push(group)
  }
  for (const road of roads) {
    const keep = prior && save?.keep && members.has(road) ? exceptions(road, prior) : []
    if (group) road.corridor = group.id
    for (const key of ['speed', 'lanes'] as const)
      if (patch[key] !== undefined && !keep.includes(key)) road[key] = patch[key]
    if (patch.pedestrians && !keep.includes('pedestrians')) road.pedestrians = patch.pedestrians
    if (patch.policy !== undefined && !keep.includes('policy')) {
      if (patch.policy) road.policy = structuredClone(patch.policy)
      else delete road.policy
    }
  }
}

// A saved selection may contain branches or disconnected carriageways.
// Report travel time only over unambiguous, legal chains of car movements.
export function corridorPaths(graph: Graph, ids: Set<number>) {
  const edges = new Map<number, Edge>()
  for (const id of ids)
    for (const signed of [id, -id]) {
      const edge = graph.edges.get(signed)
      if (edge && !(edge.forbidden & bits.car)) edges.set(signed, edge)
    }
  const next = new Map<number, number>()
  const arrivals = new Map<number, number>()
  for (const edge of edges.values()) {
    const exits = edge.next.filter((e) => e.road !== edge.road && edges.has(e.id))
    for (const e of exits) arrivals.set(e.id, (arrivals.get(e.id) ?? 0) + 1)
    if (exits.length === 1) next.set(edge.id, exits[0].id)
  }
  for (const [key, to] of next) if (arrivals.get(to)! > 1) next.delete(key)
  const internal = new Set(next.values())
  const paths: number[][] = []
  function trace(first: number) {
    const path: number[] = []
    let id: number | undefined = first
    while (id !== undefined && edges.delete(id)) {
      path.push(id)
      id = next.get(id)
    }
    paths.push(path)
  }
  for (const id of edges.keys()) if (!internal.has(id)) trace(id)
  for (const id of edges.keys()) trace(id)
  return paths
}
