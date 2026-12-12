import type { Game } from '../../city/game.ts'
import type { Road } from '../../core/model.ts'
import type { Edge } from '../../core/routes.ts'
import { averageQueue } from './history.ts'

// A passenger car and its standstill gap occupy roughly seven metres.
// Use the same reference length for live and historical readings.
export function storageShare(edge: Edge, queued: number) {
  return (queued * 7) / (edge.length * edge.road.lanes)
}

export function queuePressure(game: Game, road: Road, minutes: number, direction?: Edge) {
  let peak: { edge: Edge; queued: number; share: number } | undefined
  for (const id of direction ? [direction.id] : [road.id, -road.id]) {
    const link = game.sim.traffic.get(id)
    if (!link) continue
    const queued = minutes ? averageQueue(game, id, minutes) : link.queue
    if (queued === undefined) continue
    const share = storageShare(link.edge, queued)
    if (!peak || share > peak.share) peak = { edge: link.edge, queued, share }
  }
  return peak
}

export const pressureBands = [
  ['#98abb3', '<4%'],
  ['#d9a540', '4–18%'],
  ['#da7027', '18–40%'],
  ['#bd3a20', '>40% of storage'],
] as const
