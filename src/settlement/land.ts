import { workerShare } from '../city/development.ts'
import type { Density } from '../city/density.ts'
import { center, distance, inside, mix } from '../core/geometry.ts'
import type { City, Point, Use } from '../core/model.ts'
import { districtAt } from '../districts/model.ts'
import type { Control, Proposal } from './plan.ts'
import { RailReserve, crosses } from './rail.ts'

export function buildable(city: City, p: Point, mode: Control) {
  const district = districtAt(city, p)
  return (
    district?.development !== 'hold' && (mode === 'organic' || (mode === 'guided' && !!district))
  )
}

// A narrow reserve can fall between two samples, or fit entirely inside a
// parcel. Keep each new lot or street section within one planning area.
export function permitted(city: City, points: Point[], mode: Control) {
  if (!city.districts?.length) return mode === 'organic'
  if (!points.every((p) => buildable(city, p, mode))) return false
  for (const district of city.districts) {
    if (mode === 'organic' && district.development !== 'hold') continue
    const ring = district.polygon
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      if (points.length > 2 && inside(points, ring[i])) return false
      for (let k = 0, l = points.length - 1; k < points.length; l = k++) {
        if (crosses(points[k], points[l], ring[i], ring[j])) return false
      }
    }
  }
  return points.every((p, i) => buildable(city, mix(p, points[(i + 1) % points.length], 0.5), mode))
}

export function neighbourhood(city: City, plan: Proposal, reserve?: RailReserve) {
  if (!reserve) {
    reserve = new RailReserve(city)
    reserve.protectRoads(city)
  }
  const fits = (polygon: Point[]) =>
    permitted(city, polygon, plan.policy) && reserve.lotFits(polygon)
  const origin = center(plan.points)
  const stop = city.transit?.stops.find((s) => s.id === plan.station)
  const freight = !stop && city.nodes.some((n) => n.gateway && distance(n, origin) < 900)
  const totals = { housing: 0, office: 0, industry: 0, retail: 0 }
  function include(use: Use, capacity: number) {
    if (use === 'housing' || use === 'office' || use === 'retail' || use === 'industry')
      totals[use] += capacity
  }
  for (const zone of city.zones)
    if (distance(center(zone.polygon), origin) < 750) include(zone.use, zone.capacity)
  function use(): Use {
    const { housing, office, industry, retail } = totals
    const jobs = office + industry + retail
    if (workerShare * housing <= jobs) return 'housing'
    if (!retail || retail < jobs * 0.25) return 'retail'
    if (freight && industry < jobs * 0.6) return 'industry'
    return 'office'
  }
  function tier(p: Point): Density {
    if (stop && distance(stop, p) < 300) return 'high'
    return 'medium'
  }
  return { include, use, tier, fits }
}
