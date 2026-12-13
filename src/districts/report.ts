import { develops } from '../city/development.ts'
import type { Game } from '../city/game.ts'
import { districtModes, type DistrictTrips, type DistrictWindow } from '../core/district-trips.ts'
import { area } from '../core/geometry.ts'
import { uses, type City, type Use, type Zone } from '../core/model.ts'
import type { Line, Stop } from '../transit/model.ts'
import { districtAt, type District } from './model.ts'

type UseTotals = { count: number; occupied: number; capacity: number }
export type DistrictReport = DistrictWindow & {
  area: number
  residents: number
  jobs: number
  byUse: Record<Use, UseTotals>
  zones: Zone[]
  stops: Stop[]
  lines: Line[]
  total: number
  transit: number
  transitShare: number | undefined
}

function summary(district: District, trips: DistrictWindow): DistrictReport {
  let total = 0,
    transit = 0
  for (const mode of districtModes) {
    const n = trips.inbound[mode] + trips.outbound[mode] + trips.internal[mode]
    total += n
    if (mode === 'scheduledBus' || mode === 'rail' || mode === 'metro' || mode === 'mixed')
      transit += n
  }
  const byUse = Object.fromEntries(
    Object.keys(uses).map((key) => [key, { count: 0, occupied: 0, capacity: 0 }]),
  ) as Record<Use, UseTotals>
  return {
    ...trips,
    total,
    transit,
    transitShare: total ? transit / total : undefined,
    area: area(district.polygon),
    residents: 0,
    jobs: 0,
    byUse,
    zones: [],
    stops: [],
    lines: [],
  }
}

function service(game: Game, reports: Map<number, DistrictReport>) {
  const plan = game.city.transit
  if (!plan) return
  const at = new Map<number, DistrictReport>()
  for (const stop of plan.stops) {
    const district = districtAt(game.city, stop.entrance ?? stop)
    if (!district) continue
    const row = reports.get(district.id)!
    row.stops.push(stop)
    at.set(stop.id, row)
  }
  for (const line of plan.lines) {
    const served = new Set<DistrictReport>()
    for (const id of line.stops) {
      const row = at.get(id)
      if (row) served.add(row)
    }
    for (const row of served) row.lines.push(line)
  }
}

function snapshot(game: Game, minutes: number) {
  const { city, sim } = game
  const windows = sim.districtTrips.districts(minutes)
  const reports = new Map<number, DistrictReport>()
  for (const district of city.districts ?? [])
    reports.set(district.id, summary(district, windows.get(district.id)!))
  for (const zone of city.zones) {
    const district = sim.districtTrips.districtFor(zone.id)
    if (!district) continue
    const report = reports.get(district)!
    report.zones.push(zone)
    const row = report.byUse[zone.use]
    row.count++
    row.capacity += zone.capacity
    row.occupied += zone.occupied
    if (zone.use === 'housing') report.residents += zone.occupied
    else if (develops(zone.use)) report.jobs += zone.occupied
  }
  service(game, reports)
  return reports
}

// The district list and the selected district share one scan per period.
// A layout edit replaces the city even when the clock is paused.
const cache = new WeakMap<
  DistrictTrips,
  { city: City; until: number; minutes: number; reports: Map<number, DistrictReport> }
>()

export function districtReport(game: Game, district: District, minutes: number): DistrictReport {
  const history = game.sim.districtTrips
  const until = history.closedAt
  let current = cache.get(history)
  if (
    !current ||
    current.city !== game.city ||
    current.until !== until ||
    current.minutes !== minutes
  ) {
    current = { city: game.city, until, minutes, reports: snapshot(game, minutes) }
    cache.set(history, current)
  }
  return current.reports.get(district.id)!
}
