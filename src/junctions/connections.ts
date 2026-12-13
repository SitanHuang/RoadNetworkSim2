import type { Edge } from '../core/routes.ts'
import { mergeLane } from '../core/ramps.ts'

// Bit zero is the driver's leftmost lane. The entry at index i contains
// every receiving lane reachable from incoming lane i without changing lanes.
export function allLanes(edge: Edge) {
  return (1 << edge.road.lanes) - 1
}

export function sources(rows: number[], destinations = -1) {
  let mask = 0
  for (let i = 0; i < rows.length; i++) if (rows[i] & destinations) mask |= 1 << i
  return mask
}

export function nearestLane(mask: number, lane: number) {
  const lower = mask & ((2 << lane) - 1)
  const upper = mask & ~((1 << lane) - 1)
  const left = 31 - Math.clz32(lower)
  const right = 31 - Math.clz32(upper & -upper)
  return !upper || (lower && lane - left <= right - lane) ? left : right
}

// Pair parallel lanes in order. Extra lanes fan out or merge at the outer edge.
function parallel(rows: number[], start: number, count: number, to: number, width: number) {
  for (let i = 0; i < Math.max(count, width); i++)
    rows[start + Math.min(i, count - 1)] |= 1 << (to + Math.min(i, width - 1))
}

function rampSide(approach: Edge, departure: Edge, entering: boolean) {
  const highway = entering ? departure : approach
  const merge = mergeLane(approach, departure)
  if (merge !== undefined) return merge === 0 && highway.road.lanes > 1 ? 'left' : 'right'
  const angle = departure.start - approach.end
  const side = Math.sin(angle)
  return side < 0 ? 'left' : 'right'
}

export function automaticConnections(edge: Edge, exit: Edge): number[] {
  const a = edge.road,
    b = exit.road
  const n = a.lanes,
    m = b.lanes
  const rows = Array<number>(n).fill(0)
  // At 180 degrees the sign of the sine is unstable. A U-turn always
  // connects the two lanes beside the median.
  if (exit.id === -edge.id) {
    if (edge.to.uTurns?.includes(a.id)) rows[0] = 1
    return rows
  }
  const leaving = b.kind === 'ramp' && a.kind !== 'ramp'
  const entering = a.kind === 'ramp' && b.kind !== 'ramp'
  const angle = exit.start - edge.end
  const through = Math.cos(angle) > 0.75
  if ((leaving || entering) && !a.roundabout && !b.roundabout) {
    const left = rampSide(edge, exit, entering) === 'left'
    const shared = Math.min(n, m)
    const from = leaving ? shared : n
    const to = entering ? shared : m
    parallel(rows, left ? 0 : n - from, from, left ? 0 : m - to, to)
  } else if (
    a.roundabout ||
    b.roundabout ||
    through ||
    (a.kind === 'highway' && b.kind === 'highway')
  ) {
    const drop = n - m
    // A ramp can take over lanes that end here. A reduction without
    // an exit still needs a merge into the surviving outside lane.
    const ramp = drop > 0 && edge.fork
    if (ramp) {
      const dedicated = Math.min(drop, ramp.road.lanes)
      const start = rampSide(edge, ramp, false) === 'left' ? dedicated : 0
      parallel(rows, start, n - dedicated, 0, m)
    } else parallel(rows, 0, n, 0, m)
  } else if (Math.sin(angle) > 0) rows[n - 1] = 1 << (m - 1)
  else rows[0] = 1
  return rows
}

export function compileConnections(edge: Edge) {
  if (edge.road.kind !== 'ramp' && !edge.road.roundabout)
    edge.fork = edge.next.find(
      (r) =>
        r.road.kind === 'ramp' &&
        (edge.road.kind === 'highway' || Math.cos(r.start - edge.end) > 0.75),
    )
  const overrides = edge.to.connectors?.[edge.road.id]
  for (const exit of edge.next) {
    const saved = overrides?.[exit.road.id]
    const rows = automaticConnections(edge, exit)
    if (saved && exit.id === -edge.id) {
      // A saved restriction can close this pair but cannot widen it.
      rows[0] &= saved[0] ?? 1
    } else if (saved) {
      for (let i = 0; i < Math.min(saved.length, rows.length); i++) {
        const remaining = saved[i] & allLanes(exit)
        // If a receiving lane was removed, restore the automatic assignment
        // for this row. A deliberate empty row remains closed.
        if (remaining || !saved[i]) rows[i] = remaining
      }
    }
    edge.connections.set(exit.id, rows)
  }
  if (overrides)
    edge.next = edge.next.filter((exit) => edge.connections.get(exit.id)!.some(Boolean))
}
