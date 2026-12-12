import type { Edge } from '../core/routes.ts'

// Approach and departure ports are numbered clockwise. In right-hand
// traffic the incoming lanes precede the outgoing lanes on each arm.
export function conflicts(
  from: Edge,
  to: Edge,
  lane: number,
  other: Edge,
  out: Edge,
  otherLane: number,
  incoming: number,
  otherIncoming: number,
) {
  if (from === other) {
    if (to === out) return lane === otherLane || (incoming - otherIncoming) * (lane - otherLane) < 0
    return between(from.arrival, to.departure, out.departure)
      ? incoming < otherIncoming
      : incoming > otherIncoming
  }
  if (to === out) {
    if (lane === otherLane) return true
    // At a shared exit the nearest clockwise incoming arm turns right
    // into the outside lane. Reversing this lane order crosses its path.
    const first = between(to.departure, from.arrival, other.arrival)
    return first ? lane > otherLane : lane < otherLane
  }
  return (
    between(from.arrival, to.departure, other.arrival) !==
    between(from.arrival, to.departure, out.departure)
  )
}

function between(start: number, end: number, value: number) {
  return start < end ? start < value && value < end : start < value || value < end
}
