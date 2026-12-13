import { develops } from '../city/development.ts'
import { area as parcelArea } from '../core/geometry.ts'
import type { City, Zone } from '../core/model.ts'
import { districtOf } from '../districts/model.ts'
import type { LandReading } from '../land/model.ts'
import { referenceZone } from './access.ts'
import type { Origin } from './outcomes.ts'

const residentMeasures = [
  'jobs30',
  'jobs',
  'carFreeJobs',
  'noise',
  'severance',
  'carDependence',
  'value',
] as const
type ResidentMeasure = (typeof residentMeasures)[number]
export type Metrics = Pick<LandReading, ResidentMeasure | 'workers45' | 'potential' | 'pressure'>

function totals() {
  return {
    residents: 0,
    jobs: 0,
    extraResidents: 0,
    extraJobs: 0,
    unserved: 0,
    capped: 0,
    workers45: 0,
    jobs30: 0,
    weightedJobs: 0,
    carFreeJobs: 0,
    noise: 0,
    severance: 0,
    carDependence: 0,
    value: 0,
    landArea: 0,
    landValue: 0,
    pressure: 0,
  }
}
type Totals = ReturnType<typeof totals>
function area(id: number, name: string) {
  return {
    id,
    name,
    trips: 0,
    matchedResidents: 0,
    matchedJobs: 0,
    before: totals(),
    after: totals(),
  }
}

function inventory(t: Totals, zone: Zone, reading: Metrics) {
  if (!develops(zone.use)) return
  const size = parcelArea(zone.polygon)
  t.landArea += size
  t.landValue += size * reading.value
  t.pressure += size * reading.pressure
  if (zone.use === 'housing') {
    t.residents += zone.occupied
    t.extraResidents += reading.potential
  } else {
    t.jobs += zone.occupied
    t.extraJobs += reading.potential
  }
}

function access(t: Totals, housing: boolean, weight: number, reading: Metrics) {
  if (!housing) {
    t.workers45 += weight * reading.workers45
    return
  }
  for (const key of residentMeasures)
    t[key === 'jobs' ? 'weightedJobs' : key] += weight * reading[key]
}

function summary(row: ReturnType<typeof area>) {
  const { trips, matchedResidents, matchedJobs } = row
  const mean = (value: number, n: number) => (n ? value / n : null)
  function rates(t: Totals) {
    return {
      ...t,
      capped: mean(t.capped, trips),
      workers45: mean(t.workers45, matchedJobs),
      jobs30: mean(t.jobs30, matchedResidents),
      weightedJobs: mean(t.weightedJobs, matchedResidents),
      carFreeJobs: mean(t.carFreeJobs, matchedResidents),
      noise: mean(t.noise, matchedResidents),
      severance: mean(t.severance, matchedResidents),
      carDependence: mean(t.carDependence, matchedResidents),
      value: mean(t.value, matchedResidents),
      landValue: mean(t.landValue, t.landArea),
      pressure: mean(t.pressure, t.landArea),
    }
  }
  return { ...row, before: rates(row.before), after: rates(row.after) }
}
export type DistrictImpact = ReturnType<typeof summary>

export function districtImpacts(
  before: City,
  after: City,
  a: ReadonlyMap<number, Metrics>,
  b: ReadonlyMap<number, Metrics>,
  origins: Origin[],
): DistrictImpact[] {
  const city = area(0, 'Citywide')
  const districts = new Map(after.districts?.map(({ id, name }) => [id, area(id, name)]))
  const outside = area(-1, 'Outside named districts')
  const locations = new Map<number, ReturnType<typeof area>[]>()
  const original = referenceZone(after.zones, a)
  const parts = new Map<number, Zone[]>()
  // Use one set of boundaries, even when the player drew them after pinning.
  // Keep all parts of a split frontage with its original centre.
  function groups(z: Zone) {
    const id = districtOf(after, z)?.id
    return [city, id === undefined ? outside : districts.get(id)!]
  }
  for (const zone of before.zones) {
    const rows = groups(zone)
    locations.set(zone.id, rows)
    for (const row of rows) inventory(row.before, zone, a.get(zone.id)!)
  }
  for (const zone of after.zones) {
    const id = original(zone.id)
    if (!parts.has(id)) parts.set(id, [])
    parts.get(id)!.push(zone)
    for (const row of locations.get(id) ?? groups(zone)) inventory(row.after, zone, b.get(zone.id)!)
  }
  for (const z of before.zones) {
    if (!develops(z.use) || !z.occupied) continue
    const matches = parts.get(z.id)?.filter((part) => part.use === z.use)
    if (!matches?.length) continue
    // A vacant candidate can still be evaluated at the reference population.
    const occupied = matches.reduce((sum, p) => sum + p.occupied, 0)
    const weight = occupied ? 'occupied' : 'capacity'
    const total = occupied || matches.reduce((sum, p) => sum + p.capacity, 0)
    if (!total) continue
    const housing = z.use === 'housing'
    for (const row of locations.get(z.id)!) {
      if (housing) row.matchedResidents += z.occupied
      else row.matchedJobs += z.occupied
      access(row.before, housing, z.occupied, a.get(z.id)!)
      for (const part of matches)
        access(row.after, housing, z.occupied * (part[weight] / total), b.get(part.id)!)
    }
  }
  for (const origin of origins) {
    for (const row of locations.get(origin.id) ?? [city]) {
      row.trips += origin.trips
      for (const plan of ['before', 'after'] as const) {
        row[plan].unserved += origin.trips - origin[plan].completed
        row[plan].capped += origin.trips * origin[plan].capped!
      }
    }
  }
  return (districts.size ? [city, ...districts.values(), outside] : [city]).map(summary)
}
