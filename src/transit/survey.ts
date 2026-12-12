import type { Journey, Line, ServiceRun, TransitState } from './model.ts'

export interface LineSample {
  examined: number
  best: number
  chosen: number
  paired: number
  driving: number
  transit: number
  walking: number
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

// Count each line at most once per request, including a line reached by a
// transfer. The winning journey can include several lines.
export function observeChoice(
  survey: Survey,
  examined: Set<number>,
  journey: Journey | undefined,
  driving: number,
  chosen: boolean,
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
    if (journey.legs.length > 1) line.changes++
    if (!Number.isFinite(driving)) continue
    line.paired++
    line.driving += driving
    line.transit += journey.cost
    line.walking += journey.egress + journey.legs.reduce((sum, leg) => sum + leg.walk, 0)
  }
}

export function observeDeparture(state: TransitState, run: ServiceRun, line: Line, stop: number) {
  if (!state.survey) return
  const sampleLine = sample(state.survey, line.id)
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
