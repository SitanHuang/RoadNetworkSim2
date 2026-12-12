import type { Edge, Graph } from '../core/routes.ts'

// Follow the straightest continuous movement at a fork. The two directions
// can have different endpoints because turn restrictions apply separately.
export function corridorEdges(graph: Graph, id: number): Edge[] {
  const anchor = graph.edges.get(id)
  if (!anchor) return []
  const visited = new Set([anchor.road.id])
  function extend(start: Edge, upstream: boolean) {
    const result: Edge[] = []
    let edge = start
    while (true) {
      const candidates = upstream ? graph.incoming.get(edge.from.id)! : edge.next
      let best: Edge | undefined
      let alignment = 0.75
      for (const candidate of candidates) {
        if (candidate.road.kind !== edge.road.kind) continue
        if (upstream && !candidate.next.includes(edge)) continue
        const score = Math.cos(upstream ? candidate.end - edge.start : candidate.start - edge.end)
        if (score > alignment) {
          alignment = score
          best = candidate
        }
      }
      if (!best || visited.has(best.road.id)) return result
      visited.add(best.road.id)
      result.push(best)
      edge = best
    }
  }
  const downstream = extend(anchor, false)
  return [...extend(anchor, true).reverse(), anchor, ...downstream]
}
