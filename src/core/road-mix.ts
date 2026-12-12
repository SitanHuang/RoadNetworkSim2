import type { Trip } from './demand.ts'

type Vehicle = Pick<Trip, 'vehicle' | 'busRun' | 'parkRide'>
const classes = ['taxi', 'truck', 'service', 'bus', 'scheduledBus', 'parking', 'unknown'] as const
export type RoadMode = 'car' | (typeof classes)[number]

export function roadMode(vehicle: Vehicle): RoadMode {
  if (vehicle.busRun !== undefined) return 'scheduledBus'
  if (vehicle.parkRide !== undefined) return 'parking'
  return vehicle.vehicle ?? 'car'
}

export function roadCounts(): Record<RoadMode, number> {
  return { car: 0, taxi: 0, truck: 0, service: 0, bus: 0, scheduledBus: 0, parking: 0, unknown: 0 }
}

// Most exits are private cars. Store the exceptions as sorted pairs of
// (signed edge × 8 + class, count) so a query can skip unrelated roads.
const stride = 8
export class RoadMix {
  private pending = new Map<number, number>()
  last = new Int32Array(0)

  record(id: number, vehicle: Vehicle) {
    const mode = roadMode(vehicle)
    if (mode !== 'car') this.add(id, mode, 1)
  }

  private add(id: number, mode: Exclude<RoadMode, 'car'>, count: number) {
    const key = id * stride + classes.indexOf(mode)
    this.pending.set(key, (this.pending.get(key) ?? 0) + count)
  }

  forget(id: number) {
    for (let i = 0; i < classes.length; i++) this.pending.delete(id * stride + i)
  }

  sample() {
    this.last = new Int32Array(this.pending.size * 2)
    let i = 0
    for (const key of [...this.pending.keys()].sort((a, b) => a - b)) {
      this.last[i++] = key
      this.last[i++] = this.pending.get(key)!
    }
    this.pending.clear()
  }

  save() {
    return [...this.pending]
  }

  restore(data: [number, number][] | undefined, traffic: Map<number, { exits: number }>) {
    this.pending = new Map(data)
    // Previous versions saved only the total so far in the open minute.
    if (!data) for (const [id, t] of traffic) if (t.exits) this.add(id, 'unknown', t.exits)
  }
}

export function classifyExits(counts: Record<RoadMode, number>, id: number, data: Int32Array) {
  const base = id * stride
  let left = 0,
    right = data.length / 2
  while (left < right) {
    const mid = (left + right) >>> 1
    if (data[2 * mid] < base) left = mid + 1
    else right = mid
  }
  for (let i = left * 2; i < data.length && data[i] < base + stride; i += 2) {
    counts[classes[data[i] - base]] += data[i + 1]
    counts.car -= data[i + 1]
  }
}
