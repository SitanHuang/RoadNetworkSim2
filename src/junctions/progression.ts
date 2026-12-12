import type { Edge, Graph } from '../core/routes.ts'
import { clearance } from './control.ts'

export type Stage = { edge: Edge; seconds: number; metres: number }
type Offsets = ReadonlyMap<number, number>

// Each run stores the incoming edge index at each signal in travel order.
export function signalRuns(edges: Edge[]) {
  const runs: number[][] = []
  let run: number[] = []
  function finish() {
    if (run.length >= 2) runs.push(run)
    run = []
  }
  for (const [i, e] of edges.entries()) {
    if (e.control === 'stop' || (e.control === 'signal' && e.to.actuated)) finish()
    else if (e.control === 'signal') {
      if (run.length && edges[run[0]].to.cycle !== e.to.cycle) finish()
      run.push(i)
    }
  }
  finish()
  return runs
}

function stages(edges: Edge[], speed: number) {
  const result: Stage[] = []
  let seconds = 0,
    metres = 0
  for (const [i, edge] of edges.entries()) {
    if (i) {
      metres += edge.length
      seconds += (edge.length * 3.6) / Math.min(speed, edge.road.speed)
    }
    if (edge.control === 'signal') result.push({ edge, seconds, metres })
  }
  return result
}

export function progression(graph: Graph, edges: Edge[], run: number[], speed: number) {
  const first = run[0],
    last = run.at(-1)!
  const outward = stages(edges.slice(first, last + 1), speed)
  // To reach the final signal from the far end, the reverse trip enters
  // on the road just beyond it. A one-way or a banned turn can cut it off.
  const reverse: Edge[] = []
  if (edges[last + 1]) {
    for (let i = last + 1; i > first; i--) {
      const edge = graph.edges.get(-edges[i].id)
      const previous = reverse.at(-1)
      if (!edge || edge.control === 'stop' || (previous && !previous.next.includes(edge)))
        return { outward }
      reverse.push(edge)
    }
    const exit = graph.edges.get(-edges[first].id)
    if (!exit || !reverse.at(-1)!.next.includes(exit)) return { outward }
    return { outward, back: stages(reverse, speed) }
  }
  return { outward }
}

const mod = (t: number, cycle: number) => ((t % cycle) + cycle) % cycle

export function greenWindow(edge: Edge, offsets?: Offsets) {
  const { cycle, split, id, offset } = edge.to
  const boundary = cycle * split
  const delay = edge.greenDelay ?? 0
  const phase = (edge.primary ? 0 : boundary) + delay
  const duration = (edge.primary ? boundary : cycle - boundary) - clearance - delay
  return { start: mod(phase - (offsets?.get(id) ?? offset), cycle), duration }
}

export function alignGreens(route: Stage[]) {
  const offsets = new Map<number, number>()
  const first = greenWindow(route[0].edge)
  const centre = first.start + first.duration / 2
  for (const { edge, seconds } of route.slice(1)) {
    const { cycle, offset, id } = edge.to
    const green = greenWindow(edge)
    const shift = green.start + green.duration / 2 - (centre + seconds)
    offsets.set(id, mod(Math.round(offset + shift), cycle))
  }
  return offsets
}

// Measure continuous departure intervals from the opening of the first
// green. A later window can wrap around the cycle and leave two intervals.
export function bandwidth(route: Stage[], offsets?: Offsets) {
  const first = greenWindow(route[0].edge, offsets)
  const cycle = route[0].edge.to.cycle
  let open = [{ lo: 0, hi: first.duration }]
  for (const { edge, seconds } of route.slice(1)) {
    const green = greenWindow(edge, offsets)
    const phase = mod(green.start - seconds - first.start, cycle)
    const next = []
    for (const interval of open) {
      for (const start of [phase - cycle, phase]) {
        const lo = Math.max(start, interval.lo),
          hi = Math.min(start + green.duration, interval.hi)
        if (hi - lo > 1e-8) next.push({ lo, hi })
      }
    }
    open = next
  }
  let start = 0,
    width = 0
  for (const { lo, hi } of open)
    if (hi - lo > width) {
      start = lo
      width = hi - lo
    }
  return { origin: first.start, start, width }
}

// Sweep the separation of the two departure times in whole seconds. Each
// signal can then be phased independently. Choose the offset with the most
// clearance on either side of both arrivals, and measure the resulting bands.
export function balanceGreens(outward: Stage[], back: Stage[]) {
  const first = outward[0].edge.to
  const cycle = first.cycle
  let best = alignGreens(outward)
  const score = (plan: Offsets) => {
    const a = bandwidth(outward, plan).width,
      b = bandwidth(back, plan).width
    return { narrow: Math.min(a, b), total: a + b }
  }
  let current = score(best)
  function consider(plan: Map<number, number>) {
    const trial = score(plan)
    if (
      trial.narrow > current.narrow + 1e-8 ||
      (Math.abs(trial.narrow - current.narrow) < 1e-8 && trial.total > current.total)
    ) {
      best = plan
      current = trial
    }
  }
  consider(new Map(outward.slice(1).map((s) => [s.edge.to.id, s.edge.to.offset % cycle])))
  function margin(stage: Stage) {
    const window = greenWindow(stage.edge)
    const phase = stage.seconds - window.start - stage.edge.to.offset
    return (time: number) => {
      const elapsed = mod(time + phase, cycle)
      return elapsed <= window.duration
        ? Math.min(elapsed, window.duration - elapsed)
        : Math.max(window.duration - elapsed, elapsed - cycle)
    }
  }
  const pairs = outward.map((stage, i) => ({
    id: stage.edge.to.id,
    a: margin(stage),
    b: margin(back[back.length - i - 1]),
  }))
  for (let difference = 0; difference < cycle; difference++) {
    const plan = new Map<number, number>()
    let shift = 0
    for (const { id, a, b } of pairs) {
      let bestMargin = -Infinity,
        offset = 0
      for (let t = 0; t < cycle; t++) {
        const gap = Math.min(a(t), b(t + difference))
        if (gap > bestMargin) {
          bestMargin = gap
          offset = t
        }
      }
      // Rotate all signals together to preserve the first offset.
      if (id === first.id) shift = first.offset - offset
      else plan.set(id, mod(offset + shift, cycle))
    }
    consider(plan)
  }
  return best
}
