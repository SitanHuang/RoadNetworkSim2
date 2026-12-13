import type { Driveway } from './frontage.ts'
import { redTurnWait, rightOnRed } from '../junctions/movements.ts'
import type { Edge, Graph } from './routes.ts'

// Measured time loss already includes vehicles waiting at the stop line.
// Charge the ordinary control wait once, on crossing the junction.
export function congestion(edge: Edge) {
  return Math.max(0, edge.delay - edge.controlWait)
}

type Estimate = {
  running: number
  signals: number
  stops: number
  turns: number
  congestion: number
  disruption: number
  total: number
}

interface Options {
  cap?: number
  approach?: Edge
  exit?: Driveway
  breakdown?: Estimate
}

// An approach has already been traversed, but its exit movement is still
// ahead. A driveway on the final road shortens that road alone.
export function roadTime(graph: Graph, path: number[], options?: Options) {
  let approach = options?.approach
  const cap = options?.cap ?? Infinity
  const exit = options?.exit
  const breakdown = options?.breakdown
  let duration = 0
  for (let i = 0; i < path.length; i++) {
    const edge = graph.edges.get(path[i])!
    if (approach) {
      const penalty = approach.penalty[approach.next.indexOf(edge)]
      duration += penalty
      if (breakdown) {
        const permissive = rightOnRed(approach, edge)
        const wait = permissive ? redTurnWait(approach) : approach.controlWait
        if (approach.control === 'signal' && !permissive) breakdown.signals += wait
        else breakdown.stops += wait
        breakdown.turns += penalty - wait
      }
    }
    const fraction = exit && i === path.length - 1 ? exit.x / edge.length : 1
    const running = Math.max(edge.seconds, edge.length / cap)
    const delay = congestion(edge)
    duration += fraction * (running + delay + edge.disruption)
    if (breakdown) {
      breakdown.running += fraction * running
      breakdown.congestion += fraction * delay
      breakdown.disruption += fraction * edge.disruption
    }
    approach = edge
  }
  return duration
}

export function routeEstimate(graph: Graph, path: number[]) {
  const estimate = {
    running: 0,
    signals: 0,
    stops: 0,
    turns: 0,
    congestion: 0,
    disruption: 0,
    total: 0,
  }
  estimate.total = roadTime(graph, path, { breakdown: estimate })
  return estimate
}
