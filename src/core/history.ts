import { TripReport, type ReportFrame, type TripTotals } from './trip-report.ts'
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

type State = {
  samples: Summary[]
  times: number[]
  delay: number
  distance: number
  failed: number
  rerouted: number
}
type Snapshot = State & TripTotals & { tripReport?: ReportFrame }
type Frame = State & { totals?: TripTotals; tripReport: ReportFrame }

export class History {
  private report: TripReport
  constructor(time = 0) {
    this.report = new TripReport(time)
  }

  samples: Summary[] = []
  times: number[] = []
  delay = 0
  distance = 0
  failed = 0
  rerouted = 0
  purposes: Record<string, number> = {}
  pairs: Record<string, number> = {}

  finish(
    car: Pick<Car, 'start' | 'delay' | 'distance' | 'purpose' | 'source' | 'destination'>,
    now: number,
  ) {
    this.times.push(now - car.start)
    this.delay += car.delay
    this.distance += car.distance
    this.purposes[car.purpose] = (this.purposes[car.purpose] ?? 0) + 1
    const pair = car.source + '/' + car.destination
    this.report.record(now - car.start, car.delay, car.purpose, pair)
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
    this.report.sample(time)
    this.times = []
    this.delay = this.distance = this.failed = this.rerouted = 0
  }

  period(minutes: number) {
    return this.report.period(minutes)
  }

  private state(after: number) {
    let start = this.samples.length
    while (start && this.samples[start - 1].time > after) start--
    return {
      samples: this.samples.slice(start),
      times: this.times,
      delay: this.delay,
      distance: this.distance,
      failed: this.failed,
      rerouted: this.rerouted,
      tripReport: this.report.frame(after),
    }
  }

  frame(after: number): Frame {
    if (after < this.report.coverageStart) after = -1
    const totals = after < 0 ? { pairs: this.pairs, purposes: this.purposes } : undefined
    return { ...this.state(after), totals }
  }

  save(): Snapshot {
    return { ...this.state(-1), pairs: this.pairs, purposes: this.purposes }
  }

  static restore(time: number, data: Snapshot) {
    const { tripReport, ...state } = data
    const h = Object.assign(new History(time), state)
    if (tripReport) h.report.display(tripReport, true, h)
    return h
  }

  display(data: Frame) {
    const { samples, totals, tripReport, ...state } = data
    Object.assign(this, state, totals)
    if (totals) this.samples = []
    this.samples.push(...samples)
    if (this.samples.length > 1440) this.samples.splice(0, this.samples.length - 1440)
    this.report.display(tripReport, !!totals, this)
  }
}
