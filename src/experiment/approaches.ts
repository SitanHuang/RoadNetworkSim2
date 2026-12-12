import type { Arrivals } from '../junctions/arrivals.ts'
import { Spillback } from './spillback.ts'
import { forEachSample, type GreenQueues } from '../core/road-samples.ts'
import type { Edge } from '../core/routes.ts'
import type { Simulation } from '../core/simulation.ts'

export type Observation = Arrivals &
  GreenQueues & {
    control: Edge['control']
    queue: number
    greens: number
    missed: number
  }
export type ArmComparison = {
  edge: number
  from: number
  name: string
  before?: Observation
  after?: Observation
}
export type JunctionComparison = {
  id: number
  name: string
  edited: boolean
  arms: ArmComparison[]
}
type Plan = 'before' | 'after'

function changed(a: Edge, b: Edge) {
  if (a.control !== b.control || a.primary !== b.primary) return true
  if (a.control !== 'signal') return false
  const x = a.to,
    y = b.to
  return (
    a.greenDelay !== b.greenDelay ||
    x.cycle !== y.cycle ||
    x.split !== y.split ||
    x.offset !== y.offset ||
    x.actuated?.main !== y.actuated?.main ||
    x.actuated?.cross !== y.actuated?.cross
  )
}

// The two plans can have different incoming sections. A split may reuse
// an ID, so an arm is paired only if its upstream junction also matches.
export class Approaches {
  readonly spillback = new Spillback()
  private before = new Map<number, Observation>()
  private after = new Map<number, Observation>()
  private junctions: JunctionComparison[] = []

  constructor(a: Simulation, b: Simulation) {
    const ids = new Set([...a.graph.incoming.keys(), ...b.graph.incoming.keys()])
    for (const id of ids) {
      const old = a.graph.incoming.get(id) ?? []
      const next = b.graph.incoming.get(id) ?? []
      if (!old.some((e) => e.control === 'signal') && !next.some((e) => e.control === 'signal'))
        continue
      const arms: ArmComparison[] = []
      let edited = false
      const add = (edge: Edge, plan: Plan) => {
        let arm = arms.find((r) => r.edge === edge.id && r.from === edge.from.id)
        if (!arm) {
          arm = {
            edge: edge.id,
            from: edge.from.id,
            name: edge.road.name || 'Road ' + edge.road.id,
          }
          arms.push(arm)
        } else if (changed(a.graph.edges.get(edge.id)!, edge)) edited = true
        const observation = {
          control: edge.control,
          arrivals: 0,
          onGreen: 0,
          expectedGreen: 0,
          queue: 0,
          greens: 0,
          missed: 0,
          trackedGreens: 0,
          queueAtGreen: 0,
          stillWaiting: 0,
        }
        arm[plan] = observation
        this[plan].set(edge.id, observation)
      }
      for (const edge of old) add(edge, 'before')
      for (const edge of next) add(edge, 'after')
      edited ||= arms.some((arm) => !arm.before || !arm.after)
      const name =
        b.graph.nodes.get(id)?.name ||
        a.graph.nodes.get(id)?.name ||
        [...new Set(arms.map((arm) => arm.name))].join(' / ')
      this.junctions.push({ id, name, edited, arms })
    }
  }

  // The trial window begins and ends on minute boundaries. Each sample
  // covers all vehicles present, including those admitted during warm-up.
  record(plan: Plan, frame: Int32Array) {
    const observations = this[plan]
    forEachSample(frame, (id, row) => {
      if (row.spillback) this.spillback.record(plan, id, row.spillback)
      const arm = observations.get(id)
      if (!arm) return
      arm.arrivals += row.arrivals ?? 0
      arm.onGreen += row.onGreen ?? 0
      arm.expectedGreen += row.expectedGreen ?? 0
      arm.queue += row.queue
      arm.greens += row.greens ?? 0
      arm.missed += row.missed ?? 0
      arm.trackedGreens += row.trackedGreens ?? 0
      arm.queueAtGreen += row.queueAtGreen ?? 0
      arm.stillWaiting += row.stillWaiting ?? 0
    })
  }

  report() {
    const scores = new Map<number, number>()
    for (const { id, arms } of this.junctions) {
      let change = 0
      for (const { before, after } of arms)
        change += Math.abs((before?.queue ?? 0) - (after?.queue ?? 0))
      scores.set(id, change)
    }
    return this.junctions
      .filter(
        (j) =>
          j.edited ||
          j.arms.some(
            (r) =>
              r.before?.arrivals ||
              r.after?.arrivals ||
              r.before?.greens ||
              r.after?.greens ||
              r.before?.queue ||
              r.after?.queue,
          ),
      )
      .sort(
        (a, b) =>
          Number(b.edited) - Number(a.edited) ||
          scores.get(b.id)! - scores.get(a.id)! ||
          a.id - b.id,
      )
  }
}
