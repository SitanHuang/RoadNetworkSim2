import type { Edge, Graph } from '../core/routes.ts'
import { allLanes, sources } from './connections.ts'

export const entryMargin = 15
export const exitMargin = 35

export function hasLaneChangeSpace(edge: Edge) {
  return edge.length >= entryMargin + exitMargin
}

// Work backwards from the next manoeuvre. A short pocket cannot be used
// to cross lanes. On a longer section the driver may change lanes later
// if no continuous lane reaches the preferred exit.
export function plannedSources(
  edge: Edge,
  path: number[],
  index: number,
  graph: Graph,
  horizon = 0,
) {
  if (index + 1 >= path.length) return allLanes(edge)
  const horizonRequested = horizon > 0
  let end = index + 1
  while (end + 1 < path.length) {
    const link = graph.edges.get(path[end])!
    horizon -= link.length
    if (horizon < 0 && hasLaneChangeSpace(link)) break
    end++
  }
  let mask = -1
  for (let i = end - 1; i >= index; i--) {
    const incoming = i === index ? edge : graph.edges.get(path[i])!
    const rows = incoming.connections.get(path[i + 1])
    if (!rows) return 0
    const desired = sources(rows, mask)
    if (desired) mask = desired
    else if (hasLaneChangeSpace(graph.edges.get(path[i + 1])!)) mask = sources(rows)
    else return horizonRequested ? plannedSources(edge, path, index, graph) : 0
  }
  return mask
}

// At the last lane change opportunity only the driver's actual lane is
// available. The rest of the short-link chain must also be traversable.
export function receivingMask(edge: Edge, lane: number, exit: Edge, path: number[], graph: Graph) {
  const mask = edge.connections.get(exit.id)?.[lane] ?? 0
  if (!mask || path.length < 3 || hasLaneChangeSpace(exit)) return mask
  return mask & plannedSources(exit, path, 1, graph)
}
