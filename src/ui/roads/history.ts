import type { DemandFilter } from '../../city/demand-history.ts'
import type { Edge, Graph } from '../../core/routes.ts'
import { classifyExits, roadCounts } from '../../core/road-mix.ts'
import type { Game } from '../../city/game.ts'
import type { Road } from '../../core/model.ts'
import {
  history,
  firstRoadMinute,
  detailed,
  day,
  quarter,
  ring,
  minuteStride,
  queueScale,
  bucketStride,
  bucket,
  type Log,
  type Direction,
  type WindowTotals,
} from '../../city/road-history.ts'
export { recordRoadStats, firstRoadMinute, recordedMinutes } from '../../city/road-history.ts'

export type Reading = { time: number; exits: number; queue: number; kmh?: number }

function visit(
  game: Game,
  id: number,
  minutes: number,
  read: (
    end: number,
    samples: number,
    exits: number,
    queue: number,
    cars: number,
    speed: number,
  ) => void,
) {
  const log = history(game)
  const slot = log.directions.get(id)
  if (!slot) return
  const first = Math.max(firstRoadMinute(game, minutes), slot.first)
  const { data } = slot
  if (minutes <= detailed) {
    for (let m = first; m <= log.minute; m++) {
      if (log.recorded[m % day] !== m) continue
      const k = (m % ring) * minuteStride
      const row = data?.minutes
      const count = row?.[k + 2] ?? 0
      read(m, 1, row?.[k] ?? 0, row?.[k + 1] ?? 0, count, count * (row?.[k + 3] ?? 0))
    }
    return
  }
  for (const { start, end, samples, index } of log.periods) {
    if (end < first) continue
    const q = index * bucketStride
    const row = data?.quarters
    const until = Math.min(log.minute, (bucket(end) + 1) * quarter)
    read(
      until,
      samplesSince(log, samples, start, first),
      row?.[q] ?? 0,
      row?.[q + 1] ?? 0,
      row?.[q + 2] ?? 0,
      row?.[q + 3] ?? 0,
    )
  }
}

// A direction added or replaced mid-quarter has fewer readings than the
// rest of the network in its first quarter.
function samplesSince(log: Log, samples: number, start: number, first: number) {
  for (let m = start; m < first; m++) if (log.recorded[m % day] === m) samples--
  return samples
}

export function historicalTotals(game: Game, edgeId: number, minutes: number) {
  const totals = { exits: 0, samples: 0 }
  visit(game, edgeId, minutes, (_, samples, exits) => {
    totals.exits += exits
    totals.samples += samples
  })
  return totals
}

export function roadExits(game: Game, id: number, minutes: number) {
  const log = history(game)
  const counts = roadCounts()
  const available =
    log.mixStart === log.start + 1 ? minutes : Math.min(minutes, log.minute - log.mixStart + 1)
  const { exits, samples } = historicalTotals(game, id, available)
  counts.car = exits
  const first = Math.max(
    firstRoadMinute(game, available),
    log.directions.get(id)?.first ?? Infinity,
  )
  for (let m = first; m <= log.minute; m++)
    if (log.recorded[m % day] === m) classifyExits(counts, id, log.mix[m % day])
  return { counts, samples }
}

export function series(game: Game, edgeId: number, minutes = 30) {
  const log = history(game)
  if (!log.directions.has(edgeId) || log.start === log.minute) return []
  const index = minutes > detailed ? bucket : (m: number) => m
  const first = index(firstRoadMinute(game, minutes))
  const result = Array<Reading | undefined>(index(log.minute) - first + 1).fill(undefined)
  visit(game, edgeId, minutes, (end, samples, exits, queue, count, speed) => {
    result[index(end) - first] = {
      time: end * 60,
      exits: exits / samples,
      queue: queue / (samples * queueScale),
      kmh: count ? speed / (10 * count) : undefined,
    }
  })
  return result
}

function include(log: Log, slot: Direction, totals: WindowTotals, minute: number, sign: number) {
  if (minute < slot.first || log.recorded[minute % day] !== minute) return
  totals.samples += sign
  const row = slot.data?.minutes
  if (!row) return
  const k = (minute % ring) * minuteStride
  const n = sign * row[k + 2]
  totals.queue += sign * row[k + 1]
  totals.exits += sign * row[k]
  totals.count += n
  if (n) totals.relativeSpeed += (n * row[k + 3]) / row[k + 4]
}

function mapTotals(log: Log, slot: Direction, duration: number, first: number) {
  const { minute } = log
  const last = slot.window
  if (last?.duration === duration && last.minute === minute) return last
  const grouped = duration > detailed
  if (
    last &&
    last.duration === duration &&
    last.minute === minute - 1 &&
    (!grouped || bucket(minute) === bucket(last.minute))
  ) {
    if (!grouped) include(log, slot, last, minute - duration, -1)
    include(log, slot, last, minute, 1)
    last.minute = minute
    return last
  }
  const totals = { minute, duration, samples: 0, exits: 0, count: 0, queue: 0, relativeSpeed: 0 }
  first = Math.max(slot.first, first)
  if (grouped) {
    for (const { start, end, samples, index } of log.periods) {
      if (end < first) continue
      totals.samples += samplesSince(log, samples, start, first)
      if (!slot.data) continue
      const q = index * bucketStride
      totals.queue += slot.data.quarters[q + 1]
      totals.exits += slot.data.quarters[q]
      totals.count += slot.data.quarters[q + 2]
      totals.relativeSpeed += slot.data.relative[index]
    }
  } else {
    for (let m = first; m <= minute; m++) include(log, slot, totals, m, 1)
  }
  slot.window = totals
  return totals
}

export function directionTotals(game: Game, id: number, minutes: number) {
  const log = history(game)
  const slot = log.directions.get(id)
  if (slot) return mapTotals(log, slot, minutes, firstRoadMinute(game, minutes))
}

export function historicalDirection(game: Game, id: number, minutes: number) {
  const values = directionTotals(game, id, minutes)
  if (!values?.samples) return
  const { count, relativeSpeed, exits, samples } = values
  return {
    count,
    exits,
    samples,
    ratio: count ? relativeSpeed / (10 * count) : 0,
    flow: exits / samples,
  }
}

export function averageQueue(game: Game, id: number, minutes: number) {
  const totals = directionTotals(game, id, minutes)
  if (totals?.samples) return totals.queue / (totals.samples * queueScale)
}

// Only visible roads are reduced. A pan, zoom or change between speed and
// volume reuses the same result until the next sample or network edit.
export function historicalRoad(game: Game, road: Road, minutes: number) {
  const log = history(game)
  if (log.mapMinutes !== minutes) {
    log.map.clear()
    log.mapMinutes = minutes
  }
  const cached = log.map.get(road.id)
  if (cached) return cached
  const first = firstRoadMinute(game, minutes)
  let count = 0,
    ratio = 0,
    flow = 0,
    observed = false
  for (const id of [road.id, -road.id]) {
    const slot = log.directions.get(id)
    if (!slot) continue
    const totals = mapTotals(log, slot, minutes, first)
    if (!totals.samples) continue
    observed = true
    count += totals.count
    ratio += totals.relativeSpeed
    flow += totals.exits / totals.samples
  }
  if (!observed) return
  const result = { count, flow, ratio: count ? ratio / (10 * count) : 0 }
  log.map.set(road.id, result)
  return result
}

type RankedApproach = Pick<WindowTotals, 'queue' | 'exits' | 'samples'> & { edge: Edge }
const rankings = new WeakMap<
  Log,
  { graph: Graph; minute: number; minutes: number; rows: RankedApproach[] }
>()

// Each recorded minute carries the same weight. Keep the busiest eight
// directions and only build their detailed traces once the ranking is known.
export function queueRanking(game: Game, minutes: number) {
  const log = history(game)
  const { graph, minute } = log
  const last = rankings.get(log)
  if (last?.minute === minute && last.minutes === minutes && last.graph === graph) return last.rows
  const first = firstRoadMinute(game, minutes)
  const rows: RankedApproach[] = []
  for (const [id, slot] of log.directions) {
    if (!slot.data) continue
    const { queue: units, exits, samples } = mapTotals(log, slot, minutes, first)
    const queue = units / queueScale
    if (!queue || (rows.length === 8 && queue <= rows[7].queue)) continue
    const edge = graph.edges.get(id)!
    let rank = rows.length
    while (rank && queue > rows[rank - 1].queue) rank--
    rows.splice(rank, 0, { edge, queue, exits, samples })
    if (rows.length > 8) rows.pop()
  }
  rankings.set(log, { graph, minute, minutes, rows })
  return rows
}

export function roadDemand(
  game: Game,
  id: number,
  minutes: number,
  filter: DemandFilter = 'all',
  purpose?: string,
) {
  const log = history(game)
  const first = Math.max(firstRoadMinute(game, minutes), log.directions.get(id)?.first ?? Infinity)
  return log.demand.report(id, first, filter, purpose)
}
