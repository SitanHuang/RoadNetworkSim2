import type { City, Zone } from '../core/model.ts'
import type { Random, Trip } from '../core/demand.ts'
import type { Driveway } from '../core/frontage.ts'
import { shipments } from './enterprise.ts'

/** Consolidated outbound loads. The rate table is refreshed on a new survey or a change of policy. */
export class Freight {
  private stale = true
  invalidate() {
    this.stale = true
  }
  private services: { zone: Zone; through: number }[] = []
  private total = 0
  generate(
    city: City,
    doors: Map<number, Driveway[]>,
    trips: Trip[],
    time: number,
    hour: number,
    scale: number,
    rng: Random,
    count: (rate: number) => number,
  ) {
    if (this.stale) {
      this.stale = false
      this.services = []
      this.total = 0
      const gateways = new Set(city.nodes.filter((n) => n.gateway).map((n) => n.id))
      for (const zone of city.zones) if (zone.hub && zone.use === 'industry') gateways.add(-zone.id)
      for (const zone of city.zones) {
        const volume = shipments(zone)
        if (!volume) continue
        const { origin, gateway } = zone.enterprise!
        if (!origin || !gateway || !gateways.has(gateway)) continue
        this.total += volume
        this.services.push({ zone, through: this.total })
      }
    }
    if (!this.total) return
    const frequency = hour >= 6 && hour < 18 ? 0.8 : 0.2
    for (let n = count((scale * this.total * frequency) / 43200); n > 0; n--) {
      const draw = rng.draw() * this.total
      const { zone } = this.services.find((s) => s.through > draw)!
      const { origin, gateway } = zone.enterprise!
      const entries = doors.get(zone.id)!
      const exits = gateway! < 0 ? doors.get(-gateway!) : undefined
      trips.push({
        vehicle: 'truck',
        purpose: 'Export',
        start: time,
        origin: origin!,
        target: zone.enterprise!.target ?? gateway!,
        exit: exits?.length ? exits[Math.floor(rng.draw() * exits.length)] : undefined,
        entry: entries[Math.floor(rng.draw() * entries.length)],
        source: zone.id,
        destination: -gateway!,
      })
    }
  }
}
