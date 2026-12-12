import { DemandHistory } from './demand-history.ts'
import { QueueHistory } from './queue-history.ts'
import { forEachSample, type RoadSample } from '../core/road-samples.ts'
import type { Edge, Graph } from '../core/routes.ts'
import type { Game } from './game.ts'
import { Reader, Writer, type RoadArchive } from './road-archive.ts'

export type { RoadArchive } from './road-archive.ts'
type RoadHistoryArchive = RoadArchive & {
  queueScale?: number
  constraints?: RoadArchive
  demand?: ReturnType<DemandHistory['save']>
}

// A full minute has six ten-second measurements. Store the mean queue
// in sixths of a vehicle so a brief stop survives integer compression.
export const queueScale = 6

export const detailed = 180
export const day = 1440
export const quarter = 15
// Retain one expired minute so a visible road's moving average can advance
// by subtraction after a new sample has been written.
export const ring = detailed + 1

// The minute ring contains exits, queue, vehicles, speed in tenths of
// km/h and the posted limit. The day ring holds quarter-hour sums of
// the first three and vehicle-weighted speed. Speed relative to the posted
// limit has its own sum since limits can change within a quarter hour.
export const minuteStride = 5
export const bucketStride = 4
const buckets = day / quarter
export type Direction = {
  from: number
  to: number
  first: number
  data?: { minutes: Uint16Array; quarters: Uint32Array; relative: Float64Array }
  window?: WindowTotals
}

export type WindowTotals = {
  minute: number
  duration: number
  samples: number
  exits: number
  count: number
  queue: number
  relativeSpeed: number
}

type Average = { flow: number; count: number; ratio: number }
export type Log = {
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
  demand: DemandHistory
  constraints: QueueHistory
  archive?: RoadHistoryArchive
}
const readings = new WeakMap<Game, Log>()

function direction(edge: Edge, first: number): Direction {
  return { from: edge.from.id, to: edge.to.id, first }
}

function createLog(graph: Graph, minute: number): Log {
  return {
    start: minute,
    minute,
    graph,
    directions: new Map(),
    constraints: new QueueHistory(),
    demand: new DemandHistory(),
    mix: [],
    mixBytes: 0,
    mixStart: minute + 1,
    recorded: new Float64Array(day).fill(-1),
    periods: [],
    map: new Map(),
    mapMinutes: 0,
  }
}

// Follow the signed road ID across edits, since dense graph indices can
// change. Splitting a road invalidates the old observations in both rings.
export function history(game: Game) {
  const { graph, time } = game.sim
  let log = readings.get(game)
  if (!log) {
    const minute = Math.floor(time / 60)
    log = createLog(graph, minute)
    for (const edge of graph.edges.values())
      log.directions.set(edge.id, direction(edge, minute + 1))
    readings.set(game, log)
  } else if (graph !== log.graph) {
    log.graph = graph
    log.archive = undefined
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

export function bucket(minute: number) {
  return Math.floor((minute - 1) / quarter)
}

function markMinute(log: Log, minute: number) {
  log.recorded[minute % day] = minute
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
  return newQuarter
}

function allocate() {
  return {
    minutes: new Uint16Array(ring * minuteStride),
    quarters: new Uint32Array(buckets * bucketStride),
    relative: new Float64Array(buckets),
  }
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
  log.archive = undefined
  log.map.clear()
  const { last, lastSamples } = game.sim.roadSamples
  log.demand.record(minute, game.sim.roadDemand.last)
  log.constraints.record(minute, lastSamples, last, game.sim.roadSamples.lastSpillSamples)
  const observations = new Map<number, RoadSample>()
  forEachSample(last, (id, reading) => observations.set(id, reading))
  const newQuarter = markMinute(log, minute)
  const index = bucket(minute) % buckets
  const k = (minute % ring) * minuteStride
  const q = index * bucketStride
  for (const link of game.sim.traffic.values()) {
    const slot = log.directions.get(link.edge.id)!
    const reading = observations.get(link.edge.id)
    // Some legacy and manually sampled frames contain a single snapshot.
    const count = reading?.count ?? (lastSamples ? 0 : link.count)
    const queue = reading?.queue ?? (lastSamples ? 0 : link.queue * queueScale)
    if (!slot.data && !link.flow && !count && !queue) continue
    const { minutes, quarters, relative } = (slot.data ??= allocate())
    minutes[k] = link.flow
    minutes[k + 1] = queue
    minutes[k + 2] = count
    minutes[k + 3] = Math.round((reading?.speed ?? link.speed) * 36)
    minutes[k + 4] = link.edge.road.speed
    if (newQuarter) {
      quarters.fill(0, q, q + bucketStride)
      relative[index] = 0
    }
    quarters[q] += link.flow
    quarters[q + 1] += minutes[k + 1]
    quarters[q + 2] += count
    quarters[q + 3] += count * minutes[k + 3]
    relative[index] += (count * minutes[k + 3]) / minutes[k + 4]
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

// Save the gap to each occupied slot, with zero marking the end of a ring.
// The shared minute stamps distinguish skipped samples from quiet roads.
function writeRows(
  out: Writer,
  rows: Uint16Array | Uint32Array,
  reference: number,
  relative?: Float64Array,
) {
  const stride = relative ? bucketStride : minuteStride
  let previous = -1
  for (let offset = 0; offset < rows.length; offset += stride) {
    const flow = rows[offset],
      queue = rows[offset + 1],
      count = rows[offset + 2]
    if (!(flow || queue || count)) continue
    const index = offset / stride
    out.put(index - previous)
    previous = index
    out.put(flow)
    out.put(queue)
    out.put(count)
    if (!count) continue
    const speed = rows[offset + 3]
    if (relative) {
      // Most quarters share a single limit. Keep the original weighted
      // value when division by that limit would change the result.
      const custom = relative[index] !== speed / reference
      out.put(speed * 2 + Number(custom))
      if (custom) out.ratio(relative[index])
    } else {
      const limit = rows[offset + 4]
      out.put(speed * 2 + Number(limit !== reference))
      if (limit !== reference) out.put(limit)
    }
  }
  out.put(0)
}

function readRows(
  input: Reader,
  rows: Uint16Array | Uint32Array,
  reference: number,
  relative?: Float64Array,
) {
  const stride = relative ? bucketStride : minuteStride
  let index = -1
  for (let gap = input.get(); gap; gap = input.get()) {
    index += gap
    const offset = index * stride
    if (offset >= rows.length) throw new Error('Invalid road history sample index.')
    rows[offset] = input.get()
    rows[offset + 1] = input.get()
    rows[offset + 2] = input.get()
    if (!rows[offset + 2]) continue
    const code = input.get()
    const speed = Math.floor(code / 2)
    rows[offset + 3] = speed
    if (relative) relative[index] = code % 2 ? input.ratio() : speed / reference
    else rows[offset + 4] = code % 2 ? input.get() : reference
  }
}

export function exportRoadHistory(game: Game): RoadHistoryArchive | undefined {
  const log = history(game)
  if (log.start === log.minute) return
  if (log.archive) return log.archive
  const out = new Writer()
  out.put(log.start)
  out.put(log.minute)
  out.put(log.mixStart)
  for (let m = Math.max(log.start + 1, log.minute - day + 1); m <= log.minute; m++) {
    const index = m % day
    const recorded = log.recorded[index] === m
    out.put(Number(recorded))
    if (!recorded || m < log.mixStart) continue
    const mix = log.mix[index]
    out.put(mix.length / 2)
    let key = 0
    for (let i = 0; i < mix.length; i += 2) {
      out.signed(mix[i] - key)
      key = mix[i]
      out.put(mix[i + 1])
    }
  }
  out.put(log.directions.size)
  for (const [id, slot] of log.directions) {
    out.signed(id)
    out.put(slot.from)
    out.put(slot.to)
    out.put(slot.first - log.start)
    if (!slot.data) {
      out.put(0)
      continue
    }
    const reference = Math.round(log.graph.edges.get(id)!.road.speed)
    out.put(reference)
    writeRows(out, slot.data.minutes, reference)
    writeRows(out, slot.data.quarters, reference, slot.data.relative)
  }
  log.archive = {
    ...out.finish(),
    queueScale,
    constraints: log.constraints.save(),
    demand: log.demand.save(),
  }
  return log.archive
}

export function importRoadHistory(game: Game, archive?: RoadHistoryArchive) {
  if (!archive) return
  const input = new Reader(archive)
  const { graph, time } = game.sim
  const log = createLog(graph, input.get())
  log.demand.restore(archive.demand)
  log.constraints.restore(archive.constraints)
  log.minute = input.get()
  log.mixStart = input.get()
  if (log.minute > Math.floor(time / 60) || log.start > log.minute)
    throw new Error('Invalid road history time.')
  for (let m = Math.max(log.start + 1, log.minute - day + 1); m <= log.minute; m++) {
    if (!input.get()) continue
    markMinute(log, m)
    if (m < log.mixStart) continue
    const count = input.get()
    if (count * 2 > input.remaining) throw new Error('Incomplete road history vehicle counts.')
    const mix = new Int32Array(count * 2)
    let key = 0
    for (let i = 0; i < mix.length; i += 2) {
      key += input.signed()
      mix[i] = key
      mix[i + 1] = input.get()
    }
    log.mix[m % day] = mix
    log.mixBytes += mix.byteLength
  }
  for (let n = input.get(); n > 0; n--) {
    const id = input.signed()
    const from = input.get(),
      to = input.get(),
      first = log.start + input.get()
    const reference = input.get()
    const data = reference ? allocate() : undefined
    if (data) {
      readRows(input, data.minutes, reference)
      readRows(input, data.quarters, reference, data.relative)
      if (!archive.queueScale) {
        for (let k = 1; k < data.minutes.length; k += minuteStride) data.minutes[k] *= queueScale
        for (let k = 1; k < data.quarters.length; k += bucketStride) data.quarters[k] *= queueScale
      }
    }
    const edge = graph.edges.get(id)
    if (edge?.from.id === from && edge.to.id === to)
      log.directions.set(id, { from, to, first, data })
  }
  if (input.remaining) throw new Error('Unexpected data at the end of the road history.')
  for (const edge of graph.edges.values()) {
    if (!log.directions.has(edge.id)) log.directions.set(edge.id, direction(edge, log.minute + 1))
  }
  readings.set(game, log)
}
