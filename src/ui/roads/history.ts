import { classifyExits, roadCounts } from '../../core/road-mix.ts'
import type { Game } from '../../city/game.ts'
import type { Road } from '../../core/model.ts'
import type { Edge, Graph } from '../../core/routes.ts'

const detailed = 180
const day = 1440
const quarter = 15
// Retain one expired minute so a visible road's moving average can advance
// by subtraction after a new sample has been written.
const ring = detailed + 1

// The minute ring contains exits, queue, vehicles, speed in tenths of
// km/h and the posted limit. The day ring holds quarter-hour sums of
// the first three and vehicle-weighted speed. Speed relative to the posted
// limit has its own sum since limits can change within a quarter hour.
const minuteStride = 5
const bucketStride = 4
const buckets = day / quarter
type Direction = {
  from: number
  to: number
  first: number
  data?: { minutes: Uint16Array; quarters: Uint32Array; relative: Float64Array }
  window?: WindowTotals
}

type WindowTotals = {
  minute: number
  duration: number
  samples: number
  exits: number
  count: number
  relativeSpeed: number
}

type Average = { flow: number; count: number; ratio: number }
type Log = {
  start: number
  minute: number
  graph: Graph
  directions: Map<number, Direction>
  recorded: Float64Array
  periods: { start: number; end: number; samples: number; index: number }[]
  mix: Int32Array[]
  mixBytes: number
  mixStart: number
  map: Map<number, Average>
  mapMinutes: number
}
const readings = new WeakMap<Game, Log>()

function direction(edge: Edge, first: number): Direction {
  return { from: edge.from.id, to: edge.to.id, first }
}

// Follow the signed road ID across edits, since dense graph indices can
// change. Splitting a road invalidates the old observations in both rings.
function history(game: Game) {
  const { graph, time } = game.sim
  let log = readings.get(game)
  if (!log) {
    const minute = Math.floor(time / 60)
    log = {
      start: minute,
      minute,
      graph,
      directions: new Map(),
      mix: [],
      mixBytes: 0,
      mixStart: minute + 1,
      recorded: new Float64Array(day).fill(-1),
      periods: [],
      map: new Map(),
      mapMinutes: 0,
    }
    for (const edge of graph.edges.values())
      log.directions.set(edge.id, direction(edge, minute + 1))
    readings.set(game, log)
  } else if (graph !== log.graph) {
    log.graph = graph
    log.map.clear()
    for (const id of log.directions.keys()) if (!graph.edges.has(id)) log.directions.delete(id)
    for (const edge of graph.edges.values()) {
      const old = log.directions.get(edge.id)
      if (!old || old.from !== edge.from.id || old.to !== edge.to.id)
        log.directions.set(edge.id, direction(edge, log.minute + 1))
    }
  }
  return log
}

function bucket(minute: number) {
  return Math.floor((minute - 1) / quarter)
}

export function recordRoadStats(game: Game) {
  const minute = Math.floor(game.sim.time / 60)
  const log = history(game)
  if (minute <= log.minute) return
  log.minute = minute
  // Keep the most recent complete breakdowns on large networks. A missing
  // breakdown must never be interpreted as an all-car minute.
  const mix = game.sim.roadMix.last
  log.mixBytes += mix.byteLength
  while (
    log.mixStart < minute &&
    (log.mixStart <= minute - day || log.mixBytes > 32 * 1024 * 1024)
  ) {
    const index = log.mixStart++ % day
    log.mixBytes -= log.mix[index]?.byteLength ?? 0
    delete log.mix[index]
  }
  log.mix[minute % day] = mix
  log.recorded[minute % day] = minute
  log.map.clear()
  const k = (minute % ring) * minuteStride
  // Share the sample counts across all directions. A gap in the display
  // frames can leave a quarter partially sampled or skip it altogether.
  const index = bucket(minute) % buckets
  const last = log.periods.at(-1)
  const newQuarter = !last || bucket(last.end) !== bucket(minute)
  if (newQuarter) {
    const cutoff = (bucket(minute) + 1) * quarter - day
    while (log.periods.length && log.periods[0].end <= cutoff) log.periods.shift()
    log.periods.push({ start: minute, end: minute, samples: 1, index })
  } else {
    last.end = minute
    last.samples++
  }
  const q = index * bucketStride
  for (const link of game.sim.traffic.values()) {
    const slot = log.directions.get(link.edge.id)!
    if (!slot.data && !link.flow && !link.count && !link.queue) continue
    const { minutes, quarters, relative } = (slot.data ??= {
      minutes: new Uint16Array(ring * minuteStride),
      quarters: new Uint32Array(buckets * bucketStride),
      relative: new Float64Array(buckets),
    })
    minutes[k] = link.flow
    minutes[k + 1] = link.queue
    minutes[k + 2] = link.count
    minutes[k + 3] = Math.round(link.speed * 36)
    minutes[k + 4] = link.edge.road.speed
    if (newQuarter) {
      quarters.fill(0, q, q + bucketStride)
      relative[index] = 0
    }
    quarters[q] += link.flow
    quarters[q + 1] += link.queue
    quarters[q + 2] += link.count
    quarters[q + 3] += link.count * minutes[k + 3]
    relative[index] += (link.count * minutes[k + 3]) / minutes[k + 4]
  }
}

// Minutes are labelled by their end. Exclude the oldest bucket if part of
// it predates the requested window. The newest bucket may still be open.
export function firstRoadMinute(game: Game, minutes: number) {
  const log = history(game)
  const cutoff = log.minute - minutes
  const start = minutes > detailed ? Math.ceil(cutoff / quarter) * quarter : cutoff
  return Math.max(log.start, start) + 1
}

export function recordedMinutes(game: Game, minutes: number) {
  const log = history(game)
  let samples = 0
  for (let m = firstRoadMinute(game, minutes); m <= log.minute; m++)
    if (log.recorded[m % day] === m) samples++
  return samples
}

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
      queue: queue / samples,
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
  totals.exits += sign * row[k]
  totals.count += n
  if (n) totals.relativeSpeed += (n * row[k + 3]) / row[k + 4]
}

function mapTotals(log: Log, slot: Direction, duration: number, first: number) {
  const { minute } = log
  const last = slot.window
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
  const totals = { minute, duration, samples: 0, exits: 0, count: 0, relativeSpeed: 0 }
  first = Math.max(slot.first, first)
  if (grouped) {
    for (const { start, end, samples, index } of log.periods) {
      if (end < first) continue
      totals.samples += samplesSince(log, samples, start, first)
      if (!slot.data) continue
      const q = index * bucketStride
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
