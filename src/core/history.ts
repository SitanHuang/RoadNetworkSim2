import type { Car, Traffic } from './driving.ts'

export type Summary = {
  time: number
  active: number
  pending: number
  stopped: number
  speed: number
  arrivals: number
  failed: number
  mean: number
  p90: number
  delay: number
  distance: number
  rerouted: number
}

export class History {
  samples: Summary[] = []
  times: number[] = []
  delay = 0
  distance = 0
  failed = 0
  rerouted = 0
  purposes: Record<string, number> = {}
  pairs: Record<string, number> = {}

  finish(car: Car, now: number) {
    this.times.push(now - car.start)
    this.delay += car.delay
    this.distance += car.distance
    this.purposes[car.purpose] = (this.purposes[car.purpose] ?? 0) + 1
    const pair = car.source + '/' + car.destination
    this.pairs[pair] = (this.pairs[pair] ?? 0) + 1
  }

  sample(time: number, pending: number, traffic: Map<number, Traffic>) {
    let sum = 0,
      stopped = 0,
      active = 0
    for (const t of traffic.values()) {
      sum += t.speed * t.count
      active += t.count
      stopped += t.queue
      t.flow = t.exits
      t.exits = 0
    }
    const times = this.times.sort((a, b) => a - b)
    const n = times.length || 1
    this.samples.push({
      time,
      pending,
      active,
      stopped,
      speed: (sum * 3.6) / (active || 1),
      arrivals: times.length,
      failed: this.failed,
      mean: times.reduce((a, b) => a + b, 0) / n,
      p90: times[Math.ceil(0.9 * n) - 1] ?? 0,
      delay: this.delay / n,
      distance: this.distance / n,
      rerouted: this.rerouted,
    })
    if (this.samples.length > 1440) this.samples.shift()
    this.times = []
    this.delay = this.distance = this.failed = this.rerouted = 0
  }
}
