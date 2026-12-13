import { speed } from '../walk/network.ts'
import type { Journey, Line, ServiceRun, TransitState } from './model.ts'

export interface LineSample {
  examined: number
  best: number
  chosen: number
  paired: number
  entryDelayed?: number
  entrySeconds?: number
  driving: number
  transit: number
  walking: number
  /** Pairs of proposed and chosen journeys by initial walking distance. */
  accessWalks?: number[]
  changes: number
  other: Record<number, number>
  sections: Record<
    string,
    { passengers: number; capacity: number; departures: number; peak: number }
  >
}

export interface Survey {
  start: number
  requests: number
  lines: Record<number, LineSample>
  timing?: Record<number, Timing>
}

type Timing = { calls: number; error: number; gaps: number; short: number }

const timing = (): Timing => ({ calls: 0, error: 0, gaps: 0, short: 0 })

// The first visit can have a timetable but no preceding departure. A run
// loaded from an older save can have a preceding departure but no timetable.
export function observeTiming(
  state: TransitState,
  line: number,
  scheduled?: number,
  short?: boolean,
) {
  const readings = (minuteSurvey(state, state.now).timing ??= {})
  const reading = (readings[line] ??= timing())
  if (scheduled !== undefined) {
    reading.calls++
    reading.error += Math.abs(state.now - scheduled)
  }
  if (short !== undefined) {
    reading.gaps++
    if (short) reading.short++
  }
}

export function periodTiming(state: TransitState, time: number, minutes: number) {
  const first = (Math.floor(time / 60) - minutes + 1) * 60
  const history = state.observations ?? []
  const totals: Record<number, Timing> = {}
  for (let i = history.length - 1; i >= 0; i--) {
    const observation = history[i]
    if (observation.start < first) break
    if (!observation.timing) continue
    for (const [id, reading] of Object.entries(observation.timing)) {
      const total = (totals[+id] ??= timing())
      total.calls += reading.calls
      total.error += reading.error
      total.gaps += reading.gaps
      total.short += reading.short
    }
  }
  return totals
}

export function beginSurvey(start: number): Survey {
  return { start, requests: 0, lines: {} }
}

function sample(survey: Survey, id: number) {
  return (survey.lines[id] ??= {
    examined: 0,
    best: 0,
    chosen: 0,
    paired: 0,
    driving: 0,
    transit: 0,
    walking: 0,
    changes: 0,
    other: {},
    sections: {},
  })
}

export const accessBands = [400, 800, 1200, 1600, Infinity]

function walks(line: LineSample) {
  return (line.accessWalks ??= Array(2 * accessBands.length).fill(0))
}

// Count each line at most once per request, including a line reached by a
// transfer. The winning journey can include several lines.
export function observeChoice(
  survey: Survey,
  examined: Set<number>,
  journey: Journey | undefined,
  driving: number,
  chosen: boolean,
  entryDelay = 0,
  inboundBoundary = false,
) {
  survey.requests++
  for (const id of examined) {
    const line = sample(survey, id)
    line.examined++
    if (!journey) continue
    if (!journey.legs.some((leg) => leg.line === id)) {
      const other = journey.legs[0].line
      line.other[other] = (line.other[other] ?? 0) + 1
      continue
    }
    line.best++
    if (chosen) line.chosen++
    const first = journey.legs[0]
    if (!inboundBoundary && !journey.parkingNode && first.line === id) {
      const counts = walks(line)
      const band = accessBands.findIndex((limit) => first.walk * speed <= limit)
      counts[2 * band]++
      if (chosen) counts[2 * band + 1]++
    }
    if (journey.legs.length > 1) line.changes++
    if (!Number.isFinite(driving)) continue
    line.paired++
    if (entryDelay) {
      line.entryDelayed = (line.entryDelayed ?? 0) + 1
      line.entrySeconds = (line.entrySeconds ?? 0) + entryDelay
    }
    line.driving += driving
    line.transit += journey.cost
    line.walking += journey.egress + journey.legs.reduce((sum, leg) => sum + leg.walk, 0)
  }
}

export function observeDeparture(state: TransitState, run: ServiceRun, line: Line, stop: number) {
  if (!state.survey) return
  for (const survey of [state.survey, minuteSurvey(state, state.now)]) {
    const sampleLine = sample(survey, line.id)
    const key = stop * run.direction
    const entry = (sampleLine.sections[key] ??= {
      passengers: 0,
      capacity: 0,
      departures: 0,
      peak: 0,
    })
    entry.departures++
    entry.passengers += run.riders.length
    entry.capacity += line.capacity
    entry.peak = Math.max(entry.peak, run.riders.length)
  }
}

// Both choice and departure statistics are additive except the maximum
// load. Keep sums and denominators separate until the period is selected.
export function minuteSurvey(state: TransitState, time: number) {
  const minutes = (state.observations ??= [])
  const start = Math.floor(time / 60) * 60
  if (minutes.at(-1)?.start !== start) {
    while (minutes.length && minutes[0].start <= start - 86400) minutes.shift()
    minutes.push(beginSurvey(start))
  }
  return minutes.at(-1)!
}

export function periodSurvey(state: TransitState, id: number, time: number, minutes: number) {
  const first = (Math.floor(time / 60) - minutes + 1) * 60
  const history = state.observations ?? []
  const result = beginSurvey(Math.max(first, history[0]?.start ?? time))
  for (let i = history.length - 1; i >= 0; i--) {
    const observation = history[i]
    if (observation.start < first) break
    result.requests += observation.requests
    const row = observation.lines[id]
    if (!row) continue
    const line = sample(result, id)
    for (const field of [
      'examined',
      'best',
      'chosen',
      'changes',
      'paired',
      'driving',
      'transit',
      'walking',
    ] as const)
      line[field] += row[field]
    if (row.accessWalks) {
      const counts = walks(line)
      for (const [i, count] of row.accessWalks.entries()) counts[i] += count
    }
    if (row.entryDelayed) {
      line.entryDelayed = (line.entryDelayed ?? 0) + row.entryDelayed
      line.entrySeconds = (line.entrySeconds ?? 0) + row.entrySeconds!
    }
    for (const [other, n] of Object.entries(row.other))
      line.other[+other] = (line.other[+other] ?? 0) + n
    for (const [key, reading] of Object.entries(row.sections)) {
      const entry = (line.sections[key] ??= { passengers: 0, capacity: 0, departures: 0, peak: 0 })
      entry.passengers += reading.passengers
      entry.capacity += reading.capacity
      entry.departures += reading.departures
      entry.peak = Math.max(entry.peak, reading.peak)
    }
  }
  return result
}

// The last minute may still be accumulating choices at the time of a
// frame. Replace it on the display, including when the clock is paused.
export function surveyDelta(state: TransitState, lastTime: number) {
  const rows = state.observations
  if (!rows?.length) return
  const first = Math.floor(lastTime / 60) * 60
  let offset = rows.length
  while (offset && rows[offset - 1].start >= first) offset--
  return rows.slice(offset)
}

export function displaySurvey(state: TransitState, delta: Survey[] | undefined, reset: boolean) {
  if (reset) {
    state.observations = delta
    return
  }
  if (!delta?.length) return
  const rows = (state.observations ??= [])
  while (rows.length && rows.at(-1)!.start >= delta[0].start) rows.pop()
  rows.push(...delta)
  const cutoff = rows.at(-1)!.start - 86400
  while (rows.length && rows[0].start <= cutoff) rows.shift()
}
