import { marketReports } from '../region/history.ts'
import { activityFrame } from './activity.ts'
import type { Rider, Intent, PassengerView, TransitFrame, TransitState } from './model.ts'
import type { TransitNetwork } from './network.ts'
import { pedestrian } from './walking.ts'
import { intents } from './intent.ts'

export function transitFrame(
  network: TransitNetwork,
  state: TransitState,
  parking: Record<number, number>,
  watched?: PassengerView,
): TransitFrame {
  const { runs, totals, counts, driving, recent, now } = state
  const queues: Record<number, number> = {},
    waiting: Record<number, number> = {}
  const lineQueues: Record<number, Record<number, number>> = {}
  const directionQueues: Record<number, Record<number, number>> = {}
  const platforms: Record<number, Intent> = {}
  const approaching: TransitFrame['approaching'] = {}
  // Each remaining leg is a prospective boarding. Once passengers have
  // reached a platform, their next boarding is already in the queue.
  function beforeBoarding(rider: Rider, phase?: 'driving' | 'onFoot') {
    for (let i = rider.leg + (phase ? 0 : 1); i < rider.legs.length; i++) {
      const id = rider.legs[i].line
      const counts = (approaching[id] ??= { onFoot: 0, driving: 0, transfer: 0 })
      if (i === rider.leg && phase) counts[phase]++
      else counts.transfer++
    }
  }
  const drivers = Object.values(driving)
  let drivingHome = 0
  for (const rider of drivers) {
    if (rider.pickup) drivingHome++
    else beforeBoarding(rider, 'driving')
  }
  for (const run of runs) for (const rider of run.riders) beforeBoarding(rider)
  let walking = state.walking.length
  const positions: number[] = [],
    ids: number[] = []
  for (const r of state.walking) pedestrian(network, r, now, positions, ids)
  for (const [stop, queue] of Object.entries(state.queues)) {
    queues[+stop] = 0
    if (queue.length) platforms[+stop] = intents(queue, now)
    for (const rider of queue) {
      beforeBoarding(rider, rider.ready > now ? 'onFoot' : undefined)
      if (rider.ready > now) {
        walking++
        pedestrian(network, rider, now, positions, ids)
        continue
      }
      queues[+stop]++
      const { line, direction } = rider.legs[rider.leg]
      const atStop = (lineQueues[line] ??= {})
      atStop[+stop] = (atStop[+stop] ?? 0) + 1
      const byDirection = (directionQueues[line * direction] ??= {})
      byDirection[+stop] = (byDirection[+stop] ?? 0) + 1
      waiting[line] = (waiting[line] ?? 0) + 1
    }
  }
  return {
    runs: runs.map(({ riders, timetable, ...r }) => ({
      ...r,
      load: riders.length,
      intent: intents(riders, now),
    })),
    markets: marketReports(state),
    watched,
    survey: state.survey,
    lineQueues,
    directionQueues,
    walkerIds: new Uint32Array(ids),
    totals,
    counts,
    queues,
    platforms,
    access: driving,
    time: now,
    walkers: new Float32Array(positions),
    parking,
    waiting,
    approaching,
    samples: recent,
    history: state.history,
    activity: activityFrame(state),
    walking,
    driving: drivers.length,
    drivingHome,
  }
}
