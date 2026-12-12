import { measureQueues, queueChanges } from './entry-queues.ts'
import type { Trip } from './demand.ts'

type Outcome = 'admitted' | 'entry' | 'access' | 'route'
type Scope = { origin: number } | { road: number }
type Minute = { time: number; outcomes: number[]; queues: number[] }
type Window = { since: number; until: number; samples: Minute[]; retired: [number, number][] }
type Snapshot = Window & { open: Minute }

const day = 24 * 3600
export const formerSection = Number.MIN_SAFE_INTEGER

function outcomes() {
  return { admitted: 0, admittedSeconds: 0, entry: 0, access: 0, route: 0 }
}
type Counts = ReturnType<typeof outcomes>

function included(trip: Trip) {
  return trip.busRun === undefined && !trip.trial && trip.purpose !== 'Regional'
}

function tally() {
  return { ...outcomes(), peak: 0, peakTime: undefined as number | undefined, seconds: 0 }
}
export type EntryTotals = ReturnType<typeof tally>
type Report = {
  since: number
  until: number
  totals: EntryTotals
  groups: Map<number, EntryTotals>
  series: { time: number; peak: number }[]
}

function add(row: Counts, data: number[], offset: number) {
  row.admitted += data[offset]
  row.admittedSeconds += data[offset + 1]
  row.entry += data[offset + 2]
  row.access += data[offset + 3]
  row.route += data[offset + 4]
}

function group(scope: Scope | undefined, source: number, edge: number) {
  if (!scope) return source
  if ('origin' in scope) return source === scope.origin ? edge : undefined
  if (scope.road === Math.abs(edge)) return source
}

// Each decision belongs to the requested driveway, even if the driver
// eventually enters at a different junction. Edge zero means no driveway.
export class EntryHistory {
  private since: number
  private until: number
  private samples: Minute[] = []
  private decisions = new Map<number, Map<number, Counts>>()
  private queues: number[] = []
  private cached = new Map<string, Report>()
  private retired = new Map<number, number>()

  // A new junction can leave a shorter section with the original road ID.
  // Retain the earlier measurements in city and district totals only.
  retire(edge: number) {
    this.cached.clear()
    this.retired.set(edge, this.until)
    for (const [source, roads] of this.decisions) {
      const row = roads.get(edge)
      if (!row) continue
      const former = this.counts(source, formerSection)
      for (const key of Object.keys(row) as (keyof Counts)[]) former[key] += row[key]
      roads.delete(edge)
    }
    for (let i = 2; i < this.queues.length; i += 4)
      if (this.queues[i] === edge) this.queues[i] = formerSection
  }

  constructor(time: number) {
    this.since = this.until = time
  }

  private counts(source: number, edge: number) {
    let roads = this.decisions.get(source)
    if (!roads) this.decisions.set(source, (roads = new Map()))
    let row = roads.get(edge)
    if (!row) roads.set(edge, (row = outcomes()))
    return row
  }

  resolve(trip: Trip, time: number, result: Outcome) {
    if (!included(trip)) return
    const row = this.counts(trip.source, trip.entry?.edge ?? 0)
    row[result]++
    if (result === 'admitted') row.admittedSeconds += time - trip.start
  }

  // A nonempty queue occupies the interval until the next admission pass.
  // Keep simultaneous readings together so district peaks can be computed
  // across several entrances even when their individual peaks differ.
  observe(time: number, pending: Trip[]) {
    if (!pending.length) return
    const rows = new Map<number, Map<number, number>>()
    for (const trip of pending) {
      if (!included(trip)) continue
      const edge = trip.entry?.edge ?? 0
      let roads = rows.get(trip.source)
      if (!roads) rows.set(trip.source, (roads = new Map()))
      roads.set(edge, (roads.get(edge) ?? 0) + 1)
    }
    for (const [source, roads] of rows)
      for (const [edge, count] of roads) this.queues.push(time, source, edge, count)
  }

  private minute(time: number): Minute {
    const data: number[] = []
    for (const [source, roads] of this.decisions)
      for (const [edge, c] of roads)
        data.push(source, edge, c.admitted, c.admittedSeconds, c.entry, c.access, c.route)
    return { time, outcomes: data, queues: this.queues }
  }

  sample(time: number) {
    if (this.decisions.size || this.queues.length) {
      const minute = this.minute(time)
      if (minute.queues.length) minute.queues = queueChanges(time, minute.queues)
      this.samples.push(minute)
    }
    this.queues = []
    this.decisions.clear()
    this.until = time
    this.since = Math.max(this.since, time - day)
    this.expire()
  }

  private expire() {
    this.cached.clear()
    for (const [edge, time] of this.retired) if (time <= this.since) this.retired.delete(edge)
    while (this.samples.length && this.samples[0].time <= this.since) this.samples.shift()
  }

  report(minutes: number, scope?: Scope): Report {
    const focus = !scope
      ? 'city'
      : 'origin' in scope
        ? 'origin/' + scope.origin
        : 'road/' + scope.road
    const key = focus + '/' + minutes
    const cached = this.cached.get(key)
    if (cached) return cached
    const until = this.until
    const since = Math.max(this.since, until - minutes * 60)
    const totals = tally()
    const groups = new Map<number, EntryTotals>()
    function entry(id: number) {
      let row = groups.get(id)
      if (!row) groups.set(id, (row = tally()))
      return row
    }
    const length = Math.ceil((until - since) / 60)
    const series = Array.from({ length }, (_, i) => ({
      time: until - (length - i - 1) * 60,
      peak: 0,
    }))
    for (const { time, outcomes, queues } of this.samples) {
      if (time <= since) continue
      const target = (source: number, edge: number) => {
        const retired = this.retired.get(edge)
        const id = group(
          scope,
          source,
          retired !== undefined && time <= retired ? formerSection : edge,
        )
        if (id !== undefined) return entry(id)
      }
      for (let i = 0; i < outcomes.length; i += 7) {
        const row = target(outcomes[i], outcomes[i + 1])
        if (!row) continue
        add(totals, outcomes, i + 2)
        add(row, outcomes, i + 2)
      }
      if (queues.length) {
        const point = series[length - 1 - (until - time) / 60]
        point.peak = measureQueues(time, queues, totals, target)
      }
    }
    const report = { since, until, totals, groups, series }
    if (this.cached.size >= 3) this.cached.clear()
    this.cached.set(key, report)
    return report
  }

  frame(after: number): Window {
    let start = this.samples.length
    while (start && this.samples[start - 1].time > after) start--
    return {
      since: this.since,
      until: this.until,
      samples: this.samples.slice(start),
      retired: [...this.retired],
    }
  }

  display(data: Window, reset: boolean) {
    this.retired = new Map(data.retired)
    this.since = data.since
    this.until = data.until
    if (reset) this.samples = []
    this.samples.push(...data.samples)
    this.expire()
  }

  save(): Snapshot {
    return {
      since: this.since,
      until: this.until,
      samples: this.samples,
      retired: [...this.retired],
      open: { ...this.minute(this.until), queues: this.queues.slice() },
    }
  }

  static restore(time: number, data?: Snapshot) {
    const history = new EntryHistory(time)
    if (data) {
      history.display(data, true)
      const { outcomes, queues } = data.open
      history.queues = queues.slice()
      for (let i = 0; i < outcomes.length; i += 7)
        add(history.counts(outcomes[i], outcomes[i + 1]), outcomes, i + 2)
    }
    return history
  }
}
