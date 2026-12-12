import type { Counts, TransitState } from './model.ts'

export const periods = [15, 30, 60, 180, 360, 720, 1440] as const
export type Period = (typeof periods)[number]
export type LineActivity = {
  since: number
  samples: [time: number, boarded: number, denied: number, wait: number][]
}
type Reading = Pick<Counts, 'boarded' | 'denied' | 'wait'> & { seconds: number }

// Before a departure changes the counters, keep their previous values.
// Subtract the first such reading in (now − period, now] to include all
// boardings and denials at the same time, including opposite directions.
function firstAfter({ samples }: LineActivity, time: number) {
  let lo = 0,
    hi = samples.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (Math.round(samples[mid][0] * 1000) <= Math.round(time * 1000)) lo = mid + 1
    else hi = mid
  }
  return lo
}

export function expireActivity(state: TransitState, time: number) {
  for (const line of Object.values(state.activity)) {
    const n = firstAfter(line, time - 86400)
    if (n) line.samples.splice(0, n)
  }
}

// Only these totals cross the worker boundary. The departure records
// stay in the simulation and are included in city saves.
export function activityFrame(state: TransitState) {
  const result: Record<number, Record<Period, Reading>> = {}
  for (const [key, counts] of Object.entries(state.counts)) {
    const id = Number(key)
    const line = state.activity[id]
    const row = {} as Record<Period, Reading>
    for (const minutes of periods) {
      const duration = minutes * 60
      const seconds = line
        ? Math.min(duration, Math.round((state.now - line.since) * 1000) / 1000)
        : 0
      const sample = line?.samples[firstAfter(line, state.now - duration)]
      row[minutes] = sample
        ? {
            seconds,
            boarded: counts.boarded - sample[1],
            denied: counts.denied - sample[2],
            wait: counts.wait - sample[3],
          }
        : { seconds, boarded: 0, denied: 0, wait: 0 }
    }
    result[id] = row
  }
  return result
}
