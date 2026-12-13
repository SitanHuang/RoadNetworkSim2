import { area } from '../core/geometry.ts'
import { uses, type City, type Use, type Zone } from '../core/model.ts'
import { densityPlan, initialCapacity } from './density.ts'
import { develops, floorSpace } from './development.ts'

export const forms = {
  tower: { label: 'Office tower', use: 'office', floors: 14, coverage: 25, maxFloors: 80 },
  arcade: { label: 'Shopping arcade', use: 'retail', floors: 2, coverage: 60, maxFloors: 6 },
  courtyard: { label: 'Courtyard flats', use: 'housing', floors: 6, coverage: 50, maxFloors: 30 },
} as const

export type Building = {
  kind: keyof typeof forms
  floors: number
  /** Percentage of the site occupied by a typical floor. */
  coverage: number
}

export function buildingArea(zone: Zone) {
  const { coverage, floors } = zone.building!
  const footprint = (area(zone.polygon) * coverage) / 100
  return { footprint, gross: footprint * floors, perPlace: floorSpace[zone.use]!.perPlace }
}

function convert(zone: Zone, use: Use, label: string) {
  const old = zone.building ? forms[zone.building.kind].label : uses[zone.use]
  if (zone.name === old + ' ' + zone.id) zone.name = label + ' ' + zone.id
  if (zone.use !== use) delete zone.enterprise
  zone.use = use
  zone.automatic = false
  delete zone.construction
  delete zone.floorRatio
  delete zone.abandoned
  delete zone.vacancyTime
}

function capacity(zone: Zone, places: number) {
  zone.occupied = (zone.occupied / zone.capacity) * places
  zone.capacity = places
}

export function resizeBuilding(
  zone: Zone,
  change: Partial<Pick<Building, 'floors' | 'coverage'>> = {},
) {
  Object.assign(zone.building!, change)
  const { gross, perPlace } = buildingArea(zone)
  capacity(zone, Math.max(1, Math.min(1_000_000, Math.round(gross / perPlace))))
}

export function setBuilding(zone: Zone, kind: Building['kind']) {
  const { label, use, floors, coverage } = forms[kind]
  convert(zone, use, label)
  zone.capacityLocked = true
  zone.building = { kind, floors, coverage }
  resizeBuilding(zone)
}

export function clearBuilding(city: City, zone: Zone, use: Use) {
  convert(zone, use, uses[use])
  delete zone.building
  delete zone.capacityLocked
  if (!develops(use)) delete zone.density
  const plan = develops(use) && densityPlan(city, zone)
  const tier = plan && plan !== 'hold' ? plan : (zone.density ?? 'medium')
  capacity(zone, initialCapacity(zone.polygon, use, tier))
}
