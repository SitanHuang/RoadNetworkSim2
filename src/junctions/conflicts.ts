import { mergeLane } from '../core/ramps.ts'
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
  // The innermost lane turns back before the centre of the junction.
  // Adjacent lanes can discharge past it in either direction.
  if (from.road === to.road || other.road === out.road)
    return (from === other && incoming === otherIncoming) || (to === out && lane === otherLane)
  // A bridge ramp joins a lane of the divided mainline. The clockwise
  // order of the centre lines cannot identify the receiving carriageway.
  if (from.interchange && other.interchange) {
    const through = from.road.kind === 'highway' && to.road.kind === 'highway'
    const otherThrough = other.road.kind === 'highway' && out.road.kind === 'highway'
    if (through !== otherThrough) {
      const approach = through ? other : from
      const exit = through ? out : to
      const entryLane = through ? otherIncoming : incoming
      const merge = mergeLane(approach, exit)
      if (merge !== undefined) {
        // A connector to an inner lane also crosses the streams between
        // that lane and the side where the ramp joins the carriageway.
        if (approach.road.kind === 'ramp') {
          if (to !== out) return false
          const rampLane = through ? otherLane : lane
          const mainLane = through ? lane : otherLane
          return merge === 0 ? mainLane <= rampLane : mainLane >= rampLane
        }
        if (from !== other) return false
        const mainLane = through ? incoming : otherIncoming
        return merge === 0 ? mainLane <= entryLane : mainLane >= entryLane
      }
    }
  }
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
