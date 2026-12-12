import { activityFrame } from './activity.ts'
import type { Intent, PassengerView, TransitFrame, TransitState } from './model.ts'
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
  const platforms: Record<number, Intent> = {}
  let walking = state.walking.length
  const positions: number[] = [],
    ids: number[] = []
  for (const r of state.walking) pedestrian(network, r, now, positions, ids)
  for (const [stop, queue] of Object.entries(state.queues)) {
    queues[+stop] = 0
    if (queue.length) platforms[+stop] = intents(queue, now)
    for (const rider of queue) {
      if (rider.ready > now) {
        walking++
        pedestrian(network, rider, now, positions, ids)
        continue
      }
      queues[+stop]++
      const line = rider.legs[rider.leg].line
      const atStop = (lineQueues[line] ??= {})
      atStop[+stop] = (atStop[+stop] ?? 0) + 1
      waiting[line] = (waiting[line] ?? 0) + 1
    }
  }
  return {
    runs: runs.map(({ riders, ...r }) => ({
      ...r,
      load: riders.length,
      intent: intents(riders, now),
    })),
    watched,
    survey: state.survey,
    lineQueues,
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
    samples: recent,
    history: state.history,
    activity: activityFrame(state),
    walking,
    driving: Object.keys(driving).length,
  }
}
