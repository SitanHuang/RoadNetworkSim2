import type { Trip } from './demand.ts'
import type { VehicleKind } from './model.ts'

export const reasons = {
  access: 'No street access',
  route: 'No legal route',
  entry: 'Entry wait over 15 min',
  standstill: 'Stopped over 10 min',
  policy: 'Access hours changed',
  edit: 'Route removed by edit',
}
export type Reason = keyof typeof reasons
interface Loss {
  time: number
  source: number
  destination: number
  vehicle: VehicleKind
  reason: Reason
  road?: number
}
export function lossLog() {
  const counts: Record<Reason, number> = {
    access: 0,
    route: 0,
    entry: 0,
    standstill: 0,
    policy: 0,
    edit: 0,
  }
  return { counts, recent: [] as Loss[], entryByOrigin: {} as Record<number, number> }
}

export function recordLoss(
  log: ReturnType<typeof lossLog>,
  trip: Trip,
  time: number,
  reason: Reason,
) {
  const entry: Loss = {
    time,
    source: trip.source,
    destination: trip.destination,
    vehicle: trip.vehicle ?? 'car',
    reason,
  }
  if ('path' in trip && Array.isArray(trip.path)) entry.road = Math.abs(trip.path[0])
  if (reason === 'entry') log.entryByOrigin[trip.source] = (log.entryByOrigin[trip.source] ?? 0) + 1
  log.counts[reason]++
  log.recent.unshift(entry)
  if (log.recent.length > 24) log.recent.pop()
}
