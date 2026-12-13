import { Freight } from '../economy/freight.ts'
import { RegionalDemand } from '../region/demand.ts'
import type { City, Junction, Zone } from './model.ts'
import type { Driveway } from './frontage.ts'
import type { Trip, Random } from './demand.ts'

function morning(hour: number) {
  return Math.exp(-0.5 * ((hour - 8) / 1.6) ** 2)
}

function evening(hour: number) {
  return Math.exp(-0.5 * ((hour - 17.5) / 1.8) ** 2)
}

export function endpoint(city: City, id: number) {
  return id < 0
    ? (city.nodes.find((n) => n.id === -id)?.gateway?.name ??
        city.markets?.find((m) => m.id === -id)?.name)
    : city.zones.find((z) => z.id === id)?.name
}

// External endpoints use negative junction ids to keep them distinct from
// local activity sites in the origin-destination counts.
export class External {
  readonly freight = new Freight()
  readonly region: RegionalDemand
  private gateways: Junction[]
  private city: City
  private doors: Map<number, Driveway[]>
  private gates: Map<number, number[]>

  constructor(city: City, gates: Map<number, number[]>, doors: Map<number, Driveway[]>) {
    this.region = new RegionalDemand(city, gates, doors)
    this.doors = doors
    this.city = city
    this.gates = gates
    this.gateways = city.nodes.filter((n) => n.gateway)
  }

  generate(
    trips: Trip[],
    start: number,
    scale: number,
    rng: Random,
    count: (rate: number) => number,
    demandMinute?: number,
  ) {
    const table = this.city.regional
    if (table)
      for (let n = count((table.hourly * scale) / 3600); n > 0; n--) {
        const i = Math.floor((rng.draw() * table.pairs.length) / 2) * 2
        const origin = table.pairs[i],
          target = table.pairs[i + 1]
        trips.push({
          origin,
          target,
          source: -origin,
          destination: -target,
          start,
          purpose: 'Regional',
        })
      }
    const hour = demandMinute === undefined ? (start / 3600) % 24 : demandMinute / 60
    const am = morning(hour),
      pm = evening(hour)
    const day = 0.05 + 0.17 * Math.exp(-0.5 * ((hour - 13) / 5) ** 2)
    for (const node of this.gateways) {
      const { inbound, outbound, through } = node.gateway!
      const rate = (peak: number, reverse: number) =>
        (scale * (Math.max(peak, reverse) * day + 0.85 * (peak * am + reverse * pm))) / 3600
      if (through && this.gateways.length > 1) {
        const exits = this.gateways.filter((g) => g !== node)
        for (let n = count(rate(through, through)); n > 0; n--) {
          const end = exits[Math.floor(rng.draw() * exits.length)]
          trips.push({
            purpose: 'Through',
            source: -node.id,
            destination: -end.id,
            origin: node.id,
            target: end.id,
            start,
          })
        }
      }
      if (!this.city.zones.length || this.region.roads.has(node.id)) continue
      for (const entering of [true, false]) {
        const flow = entering ? rate(inbound, outbound) : rate(outbound, inbound)
        for (let n = count(flow); n > 0; n--) {
          const work = entering ? am >= pm : am < pm
          const z = this.choose(work, rng)
          if (!z) continue
          const ids = this.gates.get(z.id)!.filter((n) => n !== node.id)
          const access = ids[Math.floor(rng.draw() * ids.length)] ?? -1
          const doors = this.doors.get(z.id)!
          const door = doors.length ? doors[Math.floor(rng.draw() * doors.length)] : undefined
          trips.push(
            entering
              ? {
                  exit: door,
                  purpose: 'Inbound',
                  source: -node.id,
                  destination: z.id,
                  origin: node.id,
                  target: access,
                  start,
                }
              : {
                  entry: door,
                  purpose: 'Outbound',
                  source: z.id,
                  destination: -node.id,
                  origin: access,
                  target: node.id,
                  start,
                },
          )
        }
      }
    }
    this.freight.generate(this.city, this.doors, trips, start, hour, scale, rng, count)
    this.region.generate(trips, start, hour, scale, rng, count)
  }

  private choose(work: boolean, rng: Random) {
    let weight = 0,
      choice: Zone | undefined
    for (const z of this.city.zones) {
      if (!this.gates.get(z.id)!.length || z.occupied <= 0) continue
      const preferred = work ? z.use === 'office' || z.use === 'industry' : z.use === 'housing'
      const w = z.occupied * (preferred ? 1 : 0.08)
      weight += w
      if (rng.draw() * weight < w) choice = z
    }
    return choice
  }
}
