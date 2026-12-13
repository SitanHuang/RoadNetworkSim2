import type { Driveway } from '../core/frontage.ts'
import { loseRider } from './model.ts'
import type { Rider, TransitState } from './model.ts'
import type { TransitNetwork } from './network.ts'
import { movementTime } from './signals.ts'

export type Relocate = (location: Driveway) => Driveway | undefined

// Preserve compatible journeys and rescale active trains to the new running times.
export function reconcile(
  state: TransitState,
  previous: TransitNetwork,
  next: TransitNetwork,
  relocate?: Relocate,
) {
  const { departures, driving, queues, parked } = state
  const cancelled = new Set<number>()
  for (const old of previous.lines.values()) {
    const line = next.lines.get(old.id)
    if (
      !line ||
      !next.patterns.has(old.id) ||
      line.mode !== old.mode ||
      !!line.loop !== !!old.loop ||
      line.stops.length !== old.stops.length ||
      line.stops.some(
        (id, i) =>
          id !== old.stops[i] ||
          (line.mode === 'bus' && previous.nodes.get(id) !== next.nodes.get(id)),
      )
    )
      cancelled.add(old.id)
    if (
      cancelled.has(old.id) ||
      line?.first !== old.first ||
      line?.last !== old.last ||
      line?.headway !== old.headway
    ) {
      delete departures[old.id]
      delete state.lastCall[old.id]
      delete state.lastCall[-old.id]
    }
    if (cancelled.has(old.id)) {
      delete state.counts[old.id]?.variance
      delete state.runningErrors?.[old.id]
      delete state.runningErrors?.[-old.id]
    }
    if (!line) {
      delete state.counts[old.id]
      delete state.activity[old.id]
    }
  }
  function updateDriveways(r: Rider) {
    if (!relocate) return
    if (r.entry) r.entry = relocate(r.entry)
    if (r.exit) r.exit = relocate(r.exit)
  }
  // A rider walking back to a parked car still needs the home driveway.
  for (const rider of state.walking) updateDriveways(rider)
  const keep = (r: Rider) => {
    updateDriveways(r)
    if (!r.legs.slice(r.leg).some((l) => cancelled.has(l.line))) return true
    loseRider(state, r)
    return false
  }
  state.runs = state.runs.filter((run) => {
    run.riders = run.riders.filter(keep)
    if (cancelled.has(run.line)) return false
    const pattern = next.patterns.get(run.line * run.direction)!
    if (run.status === 'moving' && pattern.line.mode !== 'bus') {
      const before = movementTime(previous.patterns.get(run.line * run.direction)!, run)
      const seconds = movementTime(pattern, run)
      if (seconds !== before) {
        const fraction = Math.min(1, (state.now - run.since) / (run.until - run.since))
        run.since = state.now - fraction * seconds
        run.until = run.since + seconds
        delete run.expectedArrival
      }
    }
    return true
  })
  for (const [id, r] of Object.entries(driving)) if (!keep(r)) delete driving[+id]
  for (const [id, queue] of Object.entries(queues)) {
    const from = previous.stops.get(+id),
      to = next.stops.get(+id)
    if (from?.x !== to?.x || from?.y !== to?.y) {
      for (const rider of queue) loseRider(state, rider)
      delete queues[+id]
    } else queues[+id] = queue.filter(keep)
  }
  for (const stop of Object.keys(parked))
    if (!next.parkingAccess.has(+stop) || previous.nodes.get(+stop) !== next.nodes.get(+stop))
      delete parked[+stop]
}
