import type { Game } from '../../city/game.ts'
import {
  bucket,
  bucketStride,
  history,
  quarter,
  queueScale,
  type Log,
} from '../../city/road-history.ts'
import type { Road } from '../../core/model.ts'
import type { View } from '../view.ts'

type Interval = Log['periods'][number]
type Reading = {
  start: number
  end: number
  samples: number
  flow: number
  queue: number
  minutes: number
}
export type Profile = (Reading | undefined)[]
type Profiles = {
  graph: Log['graph']
  minute: number
  intervals: Map<number, Interval>
  city?: Profile
  selected?: { id: number; profile: Profile }
}

const profiles = new WeakMap<Log, Profiles>()

function index(log: Log) {
  const saved = profiles.get(log)
  if (saved?.graph === log.graph && saved.minute === log.minute) return saved
  const data: Profiles = {
    graph: log.graph,
    minute: log.minute,
    intervals: new Map(log.periods.map((p) => [bucket(p.start), p])),
  }
  profiles.set(log, data)
  return data
}

export function constrainPeriod(game: Game, period: number) {
  const log = history(game)
  const first = bucket(log.periods[0]?.start ?? log.minute)
  return Math.max(first, Math.min(bucket(log.minute), period))
}

function reading(log: Log, p: Interval, id?: number, directionOnly = false) {
  let start = p.start
  let samples = p.samples
  let units = 0
  let exits = 0
  const offset = p.index * bucketStride
  if (id === undefined) {
    // Every recorded minute has the same weight for city totals, including
    // minutes before a new section opened.
    for (const slot of log.directions.values()) {
      if (!slot.data || slot.first > p.end) continue
      units += slot.data.quarters[offset + 1]
      exits += slot.data.quarters[offset]
    }
  } else {
    const a = log.directions.get(id)
    const b = directionOnly ? undefined : log.directions.get(-id)
    const first = Math.min(a?.first ?? Infinity, b?.first ?? Infinity)
    if (first > p.end) return
    while (start < first) {
      if (log.recorded[start % log.recorded.length] === start) samples--
      start++
    }
    for (const slot of [a, b]) {
      if (!slot?.data || slot.first > p.end) continue
      units += slot.data.quarters[offset + 1]
      exits += slot.data.quarters[offset]
    }
  }
  const minutes = units / queueScale
  return {
    start: start - 1,
    end: p.end,
    samples,
    queue: minutes / samples,
    flow: exits / samples,
    minutes,
  }
}

export function roadQuarter(game: Game, id: number, period: number) {
  const log = history(game)
  const p = index(log).intervals.get(period)
  if (p) return reading(log, p, id)
}

export function trafficDay(game: Game, id?: number): Profile {
  const log = history(game)
  const data = index(log)
  if (id === undefined && data.city) return data.city
  if (id !== undefined && data.selected?.id === id) return data.selected.profile
  const rows: Profile = []
  if (log.periods.length) {
    const first = bucket(log.periods[0].start)
    for (let i = first; i <= bucket(log.minute); i++) {
      const p = data.intervals.get(i)
      rows.push(p && reading(log, p, id))
    }
  }
  if (id === undefined) data.city = rows
  else data.selected = { id, profile: rows }
  return rows
}

export function peakQuarter(rows: Profile, layer: View['layer']) {
  let best: Reading | undefined
  const metric = layer === 'flow' ? 'flow' : 'queue'
  for (const row of rows) if (row && (!best || row[metric] >= best[metric])) best = row
  return best && Math.floor(best.start / quarter)
}

export function approachQuarter(game: Game, id: number, period: number) {
  const log = history(game)
  const p = index(log).intervals.get(period)
  if (p) return reading(log, p, id, true)
}

export function rankedSections(game: Game, period: number, layer: View['layer']) {
  const log = history(game)
  const rows: { road: Road; data: Reading }[] = []
  const p = index(log).intervals.get(period)
  if (!p) return rows
  const field = layer === 'flow' ? 'flow' : 'queue'
  for (const road of game.city.roads) {
    const data = reading(log, p, road.id)
    if (!data || !data[field] || (rows.length === 10 && rows[9].data[field] >= data[field]))
      continue
    let i = rows.length
    while (i && rows[i - 1].data[field] < data[field]) i--
    rows.splice(i, 0, { road, data })
    if (rows.length > 10) rows.pop()
  }
  return rows
}
