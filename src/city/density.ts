import type { City, Point, Use, Zone } from '../core/model.ts'
import { area } from '../core/geometry.ts'
import { centroid, districtAt, districtOf } from '../districts/model.ts'

export const densities = ['low', 'medium', 'high'] as const
export type Density = (typeof densities)[number]
export type DensityPlan = Density | 'hold' | undefined

// Initial places per hectare. Special destinations use the same size
// multipliers, but their capacity stays fixed after placement.
const base: Record<Use, number> = {
  housing: 30,
  office: 60,
  retail: 25,
  industry: 20,
  school: 60,
  stadium: 200,
  airport: 20,
  leisure: 15,
  hospital: 60,
}
const intensity = { low: 1, medium: 3, high: 8 }

export function placesPerHectare(use: Use, tier: Density) {
  return base[use] * intensity[tier]
}

export function initialCapacity(polygon: Point[], use: Use, tier: Density) {
  return Math.min(
    1_000_000,
    Math.max(1, Math.round((area(polygon) * placesPerHectare(use, tier)) / 10000)),
  )
}

export function frontagePlan(city: City, polygon: Point[]): DensityPlan {
  if (!city.districts?.length) return
  const plan = districtAt(city, centroid(polygon))?.development
  return plan === 'inherit' ? undefined : plan
}

export function densityPlan(city: City, zone: Zone): DensityPlan {
  const plan = city.districts?.length ? districtOf(city, zone)?.development : undefined
  if (plan === 'hold') return 'hold'
  return zone.density ?? (plan === 'inherit' ? undefined : plan)
}

export function setDensity(zone: Zone, density: Density | 'inherit') {
  if (density === 'inherit') delete zone.density
  else zone.density = density
}

// Older saves carry only capacity. Give them the nearest initial density
// on the land-use map without writing a planning rule into the save.
export function densityBand(city: City, zone: Zone): Density {
  const plan = densityPlan(city, zone)
  if (!zone.building && plan && plan !== 'hold') return plan
  if (!zone.building && zone.density) return zone.density
  const scale = (10000 * zone.capacity) / (Math.max(1, area(zone.polygon)) * base[zone.use])
  return scale < 2 ? 'low' : scale < 5.5 ? 'medium' : 'high'
}
