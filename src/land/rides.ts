import { transitTo } from '../city/transit-access.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Mode } from '../transit/model.ts'
import { nextDeparture, walking } from '../transit/network.ts'
import { addReliability, reliabilityWeight } from '../transit/reliability.ts'
import { accessCost } from '../transit/walk-cost.ts'

type Platforms = Map<number, { metres: number }>
type Label = { cost: number; ready: number; reliability?: number }

// Keep the clock separate from the generalised cost. A long interchange
// can miss the final dispatch even when the expected wait is short.
function fromHome(sim: Simulation, origin: Platforms) {
  const { network, lineCounts } = sim.transit
  const weight = reliabilityWeight(network.city)
  const exits: Record<Mode, Map<number, number>> = {
    bus: new Map(),
    metro: new Map(),
    rail: new Map(),
  }
  let transfers = new Map<number, Label>()
  for (let round = 0; round < 3; round++) {
    const next = new Map<number, Label>()
    for (const pattern of network.patterns.values()) {
      const { line, stops, duration, offsets } = pattern
      const variance = weight ? lineCounts[line.id]?.variance : undefined
      const costs = exits[line.mode]
      const sections = duration.length
      let ride: Label | undefined
      for (let i = 0; i < (line.loop ? 2 * sections : sections); i++) {
        const s = i % sections
        const entry = stops[s],
          exit = stops[s + 1]
        // The second circuit supplies exits beyond the first platform.
        if (i < sections) {
          let label = transfers.get(entry)
          if (!round) {
            const path = origin.get(entry)
            if (path) {
              const seconds = walking(path.metres)
              label = { ready: sim.time + seconds, cost: accessCost(seconds, line.mode) }
            }
          }
          if (label) {
            const leave = nextDeparture(line, label.ready - offsets[s]) + offsets[s]
            const cost = label.cost + 0.9 * line.headway
            if (leave <= label.ready + line.headway && cost < (ride?.cost ?? Infinity)) {
              ride = { cost, ready: leave, reliability: label.reliability }
            }
          }
        }
        if (!ride) continue
        const run = duration[s]
        ride.cost += run * (line.mode === 'bus' ? 1.15 : 1)
        ride.ready += run
        const error = variance?.[pattern.direction * (s + 1)]
        if (error) addReliability(ride, error, weight)
        if (ride.cost < (costs.get(exit) ?? Infinity)) costs.set(exit, ride.cost)
        if (round < 2) {
          for (const [stop, seconds] of network.connections.get(exit)!) {
            const cost = ride.cost + 120 + 1.7 * seconds
            if (cost < (next.get(stop)?.cost ?? Infinity))
              next.set(stop, { cost, ready: ride.ready + seconds, reliability: ride.reliability })
          }
        }
        const dwell = offsets[s + 1] - offsets[s] - run
        ride.cost += dwell
        ride.ready += dwell
      }
    }
    if (!next.size) break
    transfers = next
  }
  const modes = Object.keys(exits) as Mode[]
  return (destination: Platforms) => {
    let best = Infinity
    for (const [stop, walk] of destination) {
      for (const mode of modes) {
        const cost = exits[mode].get(stop)
        if (cost !== undefined && cost < best)
          best = Math.min(best, cost + accessCost(walking(walk.metres), mode))
      }
    }
    return best
  }
}

export function rides(sim: Simulation) {
  const { network } = sim.transit
  const patterns = [...network.patterns.values()]
  if (!patterns.length) return
  const links = network.city.zones.map((z) => network.walkRoutes(z.id))
  return (sample: number, inbound: boolean) => {
    const walks = links[sample]
    if (!walks.size) return
    if (inbound) return Float64Array.from(links, fromHome(sim, walks))
    const destination = { id: network.city.zones[sample].id, walks, penalty: 0 }
    const find = transitTo(sim, patterns, [destination], false)
    return Float64Array.from(links, (q) => find(q).best?.cost ?? Infinity)
  }
}
