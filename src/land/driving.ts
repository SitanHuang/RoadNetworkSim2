import { schedule } from '../freight/dispatch.ts'
import { center, distance } from '../core/geometry.ts'
import type { City, Zone } from '../core/model.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { OpenSet } from '../core/search.ts'
import type { Simulation } from '../core/simulation.ts'
import { congestion } from '../core/travel-time.ts'
import { bits, restricted } from '../core/vehicles.ts'
import { feeSeconds } from '../mobility/model.ts'
import { districtParking } from '../transit/planner.ts'

type Gate = { id: number; seconds: number }

// Compile movements once per observation. Both directions use the same
// turning costs, and updated signal timing is picked up on the next study.
function movements(edges: Edge[], graph: Graph) {
  const slots = new Map([...graph.nodes.keys()].map((id, i) => [id, i]))
  const count = edges.reduce((sum, e) => sum + e.next.length, 0)
  function columns() {
    return {
      end: new Int32Array(edges.length),
      offset: new Int32Array(edges.length + 1),
      to: new Int32Array(count),
      delay: new Float64Array(count),
    }
  }
  const forward = columns(),
    backward = columns()
  for (const e of edges) {
    forward.end[e.index] = slots.get(e.to.id)!
    backward.end[e.index] = slots.get(e.from.id)!
    for (const exit of e.next) backward.offset[exit.index + 1]++
  }
  for (let i = 1; i < backward.offset.length; i++) backward.offset[i] += backward.offset[i - 1]
  const cursor = backward.offset.slice()
  let k = 0
  for (const e of edges) {
    for (let j = 0; j < e.next.length; j++) {
      const exit = e.next[j].index
      const prev = cursor[exit]++
      forward.to[k] = exit
      backward.to[prev] = e.index
      forward.delay[k++] = backward.delay[prev] = e.penalty[j]
    }
    forward.offset[e.index + 1] = k
  }
  return { slots, forward, backward }
}

// Each search is rooted at either an origin or a destination, so that a
// one-way trip to work counts both for the resident and for the employer.
export function driving(city: City, sim: Simulation) {
  const { graph } = sim
  const edges = [...graph.edges.values()]
  const open = new OpenSet(edges.length)
  const weights = Float64Array.from(edges, (e) => e.seconds + congestion(e) + e.disruption)
  const { slots, forward, backward } = movements(edges, graph)
  const forbidden = Uint8Array.from(edges, (e) => e.forbidden)
  const hour = Math.floor(sim.time / 3600) % 24
  function gates(z: Zone, kind: 'car' | 'truck') {
    if (z.policy?.exclude.includes(kind) && restricted(z.policy, hour)) return []
    if (z.frontage) {
      const e = graph.edges.get(z.frontage)
      if (!e || e.forbidden & bits[kind]) return []
    }
    const c = center(z.polygon)
    return sim.demand.gates
      .get(z.id)!
      .map((id) => ({ id, seconds: Math.min(45, distance(c, graph.nodes.get(id)!) / 4) }))
  }
  const access = city.zones.map((z) => gates(z, 'car'))
  const parking = city.zones.map((z) => {
    if (
      city.mobility &&
      z.use !== 'housing' &&
      sim.mobility.occupied(z.id) >= sim.mobility.spaces(city, z)
    )
      return Infinity
    return districtParking(z) + feeSeconds(city, z)
  })
  function travel(starts: Gate[], reverse: boolean, mask: number) {
    open.reset()
    const times = new Float64Array(slots.size).fill(Infinity)
    const { end, offset, to, delay } = reverse ? backward : forward
    const incident = reverse ? graph.incoming : graph.outgoing
    const terminal = mask === bits.truck ? new Map<number, number>() : undefined
    const first = terminal && new Map<number, number>()
    const next = terminal && new Int32Array(edges.length)
    function offer(i: number, time: number, root: number, via = -1) {
      if (forbidden[i] & mask) return
      const cost = time + weights[i]
      if (cost <= 5400 && cost < open.cost[i]) {
        open.offer(i, cost, 0, root)
        if (next) next[i] = via
      }
    }
    for (const { id, seconds } of starts) {
      // A factory and a yard can share both junctions. Their trucks
      // still have to travel along a road to reach a different entrance.
      if (!terminal) times[slots.get(id)!] = Math.min(seconds, times[slots.get(id)!])
      for (const e of incident.get(id)!) offer(e.index, seconds, id)
    }
    while (open.size) {
      const i = open.pop(),
        cost = open.cost[i]
      if (cost < times[end[i]] && (!terminal || slots.get(open.parent[i]) !== end[i])) {
        times[end[i]] = cost
        terminal?.set(end[i], open.parent[i])
        first?.set(end[i], i)
      }
      for (let j = offset[i]; j < offset[i + 1]; j++)
        offer(to[j], cost + delay[j], open.parent[i], i)
    }
    const lookup = (ends: Gate[]) => {
      let best = Infinity
      for (const { id, seconds } of ends) best = Math.min(best, seconds + times[slots.get(id)!])
      return best
    }
    function path(slot: number) {
      const ids: number[] = []
      for (let i = first?.get(slot) ?? -1; i >= 0; i = next![i]) ids.push(edges[i].id)
      return ids
    }
    return Object.assign(lookup, { terminal, path })
  }
  const gateways = city.nodes.filter((n) => n.gateway).map((n) => ({ id: n.id, seconds: 0 }))
  // A negative gateway is a transfer at an industrial zone. The routing
  // graph still ends on a street, at the least costly entrance of the hub.
  const transfers = new Map<number, { hub: number; handling: number }>()
  if (sim.hubs.length) {
    const roadGates = new Set(gateways.map((g) => g.id))
    const sites = new Map(city.zones.map((z) => [z.id, z]))
    for (const hub of sim.hubs) {
      const { headway, capacity } = schedule[hub.kind]
      const queue = sim.dispatch.report(hub.id).queued
      const handling = 20 + headway * Math.floor(queue / capacity)
      for (const gate of gates(sites.get(hub.id)!, 'truck')) {
        if (roadGates.has(gate.id)) continue
        const transfer = transfers.get(gate.id)
        if (transfer && transfer.handling <= handling + gate.seconds) continue
        transfers.set(gate.id, { hub: hub.id, handling: handling + gate.seconds })
      }
    }
    for (const [id, transfer] of transfers) gateways.push({ id, seconds: transfer.handling })
  }
  const trucks = travel(gateways, true, bits.truck)
  // Incoming deliveries need a forward search on one-way streets. Share
  // each search across all consumers in this survey.
  const loadingPoints = new Map<number, number[]>()
  const suppliers = city.zones.flatMap((z) => {
    if (z.use !== 'industry' || z.hub || z.occupied <= 0) return []
    const doors = gates(z, 'truck')
    loadingPoints.set(
      z.id,
      doors.map((d) => d.id),
    )
    return doors
  })
  const domestic = suppliers.length ? travel(suppliers, false, bits.truck) : undefined
  const imports = gateways.length ? travel(gateways, false, bits.truck) : undefined
  const exports = (z: Zone) =>
    gates(z, 'truck').filter((e) => trucks.terminal!.has(slots.get(e.id)!))
  return {
    loadingPoints,
    deliveries(z: Zone) {
      if (z.use !== 'retail' && z.use !== 'office' && z.use !== 'housing') return
      const doors = gates(z, 'truck')
      const local = domestic?.(doors) ?? Infinity
      const best =
        domestic && Number.isFinite(local) ? doors.find((d) => domestic([d]) === local) : undefined
      const loadingPoint = best ? domestic!.terminal!.get(slots.get(best.id)!) : undefined
      return { local, loadingPoint, imported: imports?.(doors) ?? Infinity }
    },
    exportRoute(z: Zone) {
      if (z.use !== 'industry' || z.hub || !gateways.length) return {}
      const entries = exports(z)
      const entry = entries.find((e) => trucks([e]) === trucks(entries))
      if (!entry) return {}
      const freightTarget = trucks.terminal?.get(slots.get(entry.id)!)
      if (!freightTarget) return {}
      const transfer = transfers.get(freightTarget)
      const gateway = transfer ? -transfer.hub : freightTarget
      const freightPath = trucks.path(slots.get(entry.id)!)
      let bottleneck
      for (const [i, id] of freightPath.entries()) {
        const edge = graph.edges.get(id)!
        const next = graph.edges.get(freightPath[i + 1])
        const seconds =
          congestion(edge) + edge.disruption + (next ? edge.penalty[edge.next.indexOf(next)] : 0)
        if (seconds >= 1 && seconds > (bottleneck?.seconds ?? 0))
          bottleneck = { road: edge.road.id, seconds }
      }
      return {
        gateway,
        freightOrigin: entry.id,
        freightTarget,
        handling: transfer?.handling,
        freightPath,
        bottleneck,
      }
    },
    freight: (z: Zone) =>
      gateways.length ? trucks(z.use === 'industry' ? exports(z) : gates(z, 'truck')) : Infinity,
    car: (sample: number, inbound: boolean) => {
      const lookup = travel(access[sample], !inbound, bits.car)
      return (other: number) => lookup(access[other]) + parking[inbound ? other : sample]
    },
  }
}
