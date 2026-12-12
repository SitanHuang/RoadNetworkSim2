import type { Traffic } from '../core/driving.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { clearance, signalState } from './control.ts'

export const minimumGreen = 7
export const passage = 3
export const detectionLength = 15

export type Phase = {
  main: boolean
  since: number
  lastSeen?: number
  opposed?: number
  clearing?: number
  last?: { main: boolean; seconds: number; reason: 'gap' | 'limit' }
}

function occupied(link: Traffic) {
  const start = link.edge.length - link.edge.setback - detectionLength
  for (const lane of link.lanes) {
    for (const car of lane) {
      if (car.x < start) break
      if (car.path.length > 1 && car.committed === undefined) return true
    }
  }
  return false
}

function update(phase: Phase, approaches: Edge[], time: number, traffic: Map<number, Traffic>) {
  if (phase.clearing !== undefined) {
    if (time < phase.clearing + clearance) return
    phase.main = !phase.main
    phase.since = time
    delete phase.clearing
    delete phase.lastSeen
    delete phase.opposed
  }

  let opposed = false
  for (const edge of approaches) {
    if (!occupied(traffic.get(edge.id)!)) continue
    if (edge.primary === phase.main) phase.lastSeen = time
    else opposed = true
  }
  if (!opposed) {
    delete phase.opposed
    return
  }
  phase.opposed ??= time
  if (time < phase.since + minimumGreen) return
  const limits = approaches[0].to.actuated!
  const limit = phase.main ? limits.main : limits.cross
  const expired = time >= phase.opposed + limit
  if (!expired && phase.lastSeen !== undefined && time < phase.lastSeen + passage) return
  phase.clearing = time
  phase.last = { main: phase.main, seconds: time - phase.since, reason: expired ? 'limit' : 'gap' }
}

function fixedPhase(edge: Edge, time: number): Phase {
  const { phase, boundary, active, remaining } = signalState(edge.to, time)
  const main = phase < boundary
  const result: Phase = { main, since: time - (main ? phase : phase - boundary) }
  if (active === 'clear') result.clearing = time + remaining - clearance
  return result
}

// A change of axis can swap the group names without changing the physical
// movements. If the new groups overlap the old ones, clear the junction.
function initialPhase(approaches: Edge[], time: number, previous?: Graph): Phase {
  const before = previous?.incoming.get(approaches[0].to.id)
  if (!before?.length || before[0].control !== 'signal') return { main: true, since: time }
  const phase = before[0].phase ?? fixedPhase(before[0], time)
  let same = false,
    swapped = false
  for (const edge of approaches) {
    const old = before.find((e) => e.id === edge.id)
    if (!old) continue
    if (old.primary === edge.primary) same = true
    else swapped = true
  }
  if (same && !swapped) return { ...phase }
  if (swapped && !same) {
    const last = phase.last
    return { ...phase, main: !phase.main, last: last && { ...last, main: !last.main } }
  }
  return { main: false, since: time, clearing: time }
}

// All arms read the same phase throughout a motion step. Only junctions with
// detectors need state in the worker, display frames and saved games.
export class ActuatedSignals {
  private controllers = new Map<number, { approaches: Edge[]; phase: Phase }>()

  constructor(graph: Graph, time: number, previous?: Graph) {
    for (const [id, approaches] of graph.incoming) {
      const first = approaches[0]
      if (first?.control !== 'signal' || !first.to.actuated) continue
      const phase = initialPhase(approaches, time, previous)
      this.controllers.set(id, { approaches, phase })
      for (const edge of approaches) edge.phase = phase
    }
  }

  update(time: number, traffic: Map<number, Traffic>) {
    for (const { phase, approaches } of this.controllers.values())
      update(phase, approaches, time, traffic)
  }

  snapshot() {
    if (!this.controllers.size) return
    return Array.from(this.controllers, ([id, { phase }]) => ({ id, phase: { ...phase } }))
  }

  restore(rows: ReturnType<ActuatedSignals['snapshot']>) {
    if (!rows) return
    for (const { id, phase } of rows) {
      const controller = this.controllers.get(id)
      if (!controller) continue
      controller.phase = { ...phase }
      for (const edge of controller.approaches) edge.phase = controller.phase
    }
  }
}
