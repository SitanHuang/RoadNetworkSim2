import type { Game } from '../../city/game.ts'
import type { Graph } from '../../core/routes.ts'

const period = 30
const readings = new WeakMap<Game, { start: number; minute: number; samples: Sample[] }>()
type Slot = { from: number; to: number; start: number }
type Sample = { minute: number; slots: Map<number, Slot>; data: Uint16Array }
const indices = new WeakMap<Graph, Map<number, Slot>>()

// Frames from the same network share a lookup by signed edge. Keep only
// numeric identifiers since an old graph would retain all its geometry.
function index(graph: Graph) {
  let slots = indices.get(graph)
  if (!slots) {
    slots = new Map()
    for (const edge of graph.edges.values())
      slots.set(edge.id, { from: edge.from.id, to: edge.to.id, start: 3 * edge.index })
    indices.set(graph, slots)
  }
  return slots
}

// Keep 30 minutes on the display thread. Each direction costs six bytes
// per sample. A zero speed code marks an empty road, distinct from a stop.
export function recordRoadStats(game: Game) {
  const sim = game.sim
  const minute = Math.floor(sim.time / 60)
  const log = readings.get(game)
  if (!log) {
    readings.set(game, { start: minute, minute, samples: [] })
    return
  }
  if (minute <= log.minute) return
  log.minute = minute
  const data = new Uint16Array(3 * sim.traffic.size)
  for (const link of sim.traffic.values()) {
    const k = 3 * link.edge.index
    data[k] = link.flow
    data[k + 1] = link.queue
    data[k + 2] = link.count ? 1 + Math.round(link.speed * 36) : 0
  }
  const samples = log.samples
  while (samples.length && minute - samples[0].minute >= period) samples.shift()
  samples.push({ minute, data, slots: index(sim.graph) })
}

export type Reading = { time: number; exits: number; queue: number; kmh?: number }

export function series(game: Game, edgeId: number) {
  const log = readings.get(game)
  const edge = game.sim.graph.edges.get(edgeId)
  if (!log?.samples.length || !edge) return []
  const first = Math.max(log.start + 1, log.minute - period + 1)
  const result = Array<Reading | undefined>(log.minute - first + 1).fill(undefined)
  for (const sample of log.samples) {
    const slot = sample.slots.get(edgeId)
    if (!slot || edge.from.id !== slot.from || edge.to.id !== slot.to) continue
    const k = slot.start
    const speed = sample.data[k + 2]
    result[sample.minute - first] = {
      time: sample.minute * 60,
      exits: sample.data[k],
      queue: sample.data[k + 1],
      kmh: speed ? (speed - 1) / 10 : undefined,
    }
  }
  return result
}
