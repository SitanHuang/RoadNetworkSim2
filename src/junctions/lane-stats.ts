import type { Car, Traffic } from '../core/driving.ts'
import { compactRows } from '../core/road-demand.ts'
import { green, turn, type Edge, type Graph } from '../core/routes.ts'

// A nonnegative destination lane records a crossing. Negative values record
// events on the approach. A missed turn retains the intended exit road.
const missed = -1
const required = -2
const mergeWait = -3
const throughWait = -4

type Minute = { rows: Int16Array | Int32Array; incomplete: Set<number> }
type Lane = {
  crossed: number
  required: number
  missed: number
  mergeSeconds: number
  throughSeconds: number
  movements: { exit: number; to?: number; count: number }[]
}

function sameLayout(before: Edge, after: Edge) {
  if (
    before.from.id !== after.from.id ||
    before.to.id !== after.to.id ||
    before.road.lanes !== after.road.lanes ||
    before.next.length !== after.next.length
  )
    return false
  return before.next.every((exit) => {
    const target = after.next.find((e) => e.id === exit.id)
    if (!target || target.road.lanes !== exit.road.lanes) return false
    const old = before.connections.get(exit.id)!
    const current = after.connections.get(exit.id)!
    return old.every((mask, i) => mask === current[i])
  })
}

export class LaneStats {
  private partial: boolean
  private incomplete = new Set<number>()
  private pending = new Map<number, number[]>()
  last?: Minute

  constructor(midMinute: boolean) {
    this.partial = midMinute
  }

  // Each approach usually has only one or two active movements. Keep one
  // short array per active approach, then pack the completed minute for display.
  private record(edge: Edge, from: number, exit: number, to: number) {
    let rows = this.pending.get(edge.id)
    if (!rows) {
      rows = []
      this.pending.set(edge.id, rows)
    }
    for (let i = 0; i < rows.length; i += 4) {
      if (rows[i] === from && rows[i + 1] === exit && rows[i + 2] === to) {
        rows[i + 3]++
        return
      }
    }
    rows.push(from, exit, to, 1)
  }

  cross(edge: Edge, lane: number, exit: Edge, to: number) {
    this.record(edge, lane, exit.id, to)
  }

  miss(edge: Edge, car: Car, exit: Edge) {
    this.record(edge, car.lane, exit.id, missed)
  }

  change(edge: Edge, lane: number) {
    this.record(edge, lane, 0, required)
  }

  // Follow the observed queue back from a turning driver. A gap in the
  // chain of physical blockers ends attribution, as does a red signal.
  observe(link: Traffic, graph: Graph, time: number) {
    const { edge } = link
    if (!green(edge, time)) return
    for (const lane of link.lanes) {
      let turning = 0
      for (const car of lane) {
        const exit = car.speed < 1.4 && graph.edges.get(car.path[1])
        if (!exit) {
          turning = 0
          continue
        }
        const straight = exit.road.kind !== 'ramp' && turn(edge, exit) === 'straight'
        if (straight && turning && car.blockedBy === turning) {
          this.record(edge, car.lane, 0, throughWait)
          turning = car.id
        } else turning = straight ? 0 : car.id
        if (
          (car.hold === 'yield' || car.hold === 'conflict' || car.hold === 'storage') &&
          ((edge.road.kind === 'ramp' && exit.road.kind === 'highway') ||
            (straight && edge.road.lanes > exit.road.lanes))
        )
          this.record(edge, car.lane, 0, mergeWait)
      }
    }
  }

  sample() {
    const rows: number[] = []
    if (!this.partial) {
      for (const [id, events] of this.pending)
        for (let i = 0; i < events.length; i += 4)
          rows.push(id, events[i], events[i + 1], events[i + 2], events[i + 3])
    }
    this.last = this.partial ? undefined : { rows: compactRows(rows), incomplete: this.incomplete }
    this.incomplete = new Set()
    this.partial = false
    this.pending.clear()
  }

  read(edge: Edge): Lane[] | undefined {
    if (!this.last || this.last.incomplete.has(edge.id)) return
    const lanes = Array.from({ length: edge.road.lanes }, (): Lane => ({
      crossed: 0,
      missed: 0,
      required: 0,
      mergeSeconds: 0,
      throughSeconds: 0,
      movements: [],
    }))
    const { rows } = this.last
    for (let i = 0; i < rows.length; i += 5) {
      if (rows[i] !== edge.id) continue
      const lane = lanes[rows[i + 1]],
        exit = rows[i + 2],
        to = rows[i + 3],
        count = rows[i + 4]
      if (to === required) lane.required = count
      else if (to === mergeWait) lane.mergeSeconds = count * 10
      else if (to === throughWait) lane.throughSeconds = count * 10
      else {
        if (to === missed) lane.missed += count
        else lane.crossed += count
        lane.movements.push({ exit, to: to === missed ? undefined : to, count })
      }
    }
    return lanes
  }

  replace(previous: Graph, graph: Graph, midMinute: boolean) {
    for (const id of this.pending.keys()) if (!graph.edges.has(id)) this.pending.delete(id)
    for (const [id, edge] of graph.edges) {
      const before = previous.edges.get(id)
      if (before && sameLayout(before, edge)) continue
      this.last?.incomplete.add(id)
      this.pending.delete(id)
      if (midMinute) this.incomplete.add(id)
    }
  }

  save() {
    return {
      partial: this.partial,
      incomplete: [...this.incomplete],
      pending: Array.from(this.pending, ([id, rows]): [number, number[]] => [id, rows.slice()]),
      last: this.last && {
        rows: Array.from(this.last.rows),
        incomplete: [...this.last.incomplete],
      },
    }
  }

  static restore(data: ReturnType<LaneStats['save']> | undefined, midMinute: boolean) {
    const stats = new LaneStats(data?.partial ?? midMinute)
    if (!data) return stats
    stats.incomplete = new Set(data.incomplete)
    for (const [id, rows] of data.pending) stats.pending.set(id, rows.slice())
    if (data.last)
      stats.last = { rows: compactRows(data.last.rows), incomplete: new Set(data.last.incomplete) }
    return stats
  }
}
