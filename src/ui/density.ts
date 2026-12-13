import { forms } from '../city/buildings.ts'
import {
  densities,
  densityBand,
  densityPlan,
  placesPerHectare,
  type Density,
} from '../city/density.ts'
import { develops } from '../city/development.ts'
import { area } from '../core/geometry.ts'
import { uses, type City, type Use, type Zone } from '../core/model.ts'
import { districtOf } from '../districts/model.ts'
import { num, row, select } from './html.ts'

const labels = { low: 'Low', medium: 'Medium', high: 'High' }

export function densityPicker(use: Use, value: number) {
  const sizes: Record<number, string> = {
    0: develops(use) ? 'District or medium' : 'Default · medium',
  }
  densities.forEach((tier, i) => {
    sizes[i + 1] = labels[tier] + ' · ' + placesPerHectare(use, tier) + '/ha'
  })
  return select('density', develops(use) ? 'Density' : 'Site size', value, sizes)
}

export function planPicker(city: City, zone: Zone) {
  if (!develops(zone.use)) return ''
  const tier = districtOf(city, zone)?.development
  const inherit =
    tier && tier !== 'hold' && tier !== 'inherit' ? 'District · ' + labels[tier] : 'Automatic'
  return select('zoneDensity', 'Density plan', zone.density ?? 'inherit', { inherit, ...labels })
}

// A layout edit replaces the zone object. Between edits, construction can
// change capacity, so refresh the inferred shade when a phase completes.
const mapBands = new WeakMap<Zone, { capacity: number; band: Density }>()

function mapBand(city: City, zone: Zone) {
  const entry = mapBands.get(zone)
  if (entry?.capacity === zone.capacity) return entry.band
  const band = densityBand(city, zone)
  mapBands.set(zone, { capacity: zone.capacity, band })
  return band
}

export function zoneLabel(city: City, zone: Zone) {
  const use = zone.building ? forms[zone.building.kind].label : uses[zone.use]
  return develops(zone.use) ? labels[mapBand(city, zone)] + ' · ' + use : use
}

export function densityAlpha(city: City, zone: Zone) {
  return develops(zone.use) ? opacity[mapBand(city, zone)] : '60'
}

const opacity: Record<Density, string> = { low: '28', medium: '68', high: 'bc' }

export function densityKey(color: string) {
  const ramp = document.createElement('span')
  ramp.append('Low ')
  for (const tier of densities) {
    const dot = document.createElement('i')
    dot.className = 'dot'
    dot.style.background = color + opacity[tier]
    ramp.append(dot)
  }
  ramp.append(' High')
  ramp.title =
    'Planned density, or the nearest capacity per hectare where no plan applies. Growth → Density shows current occupancy.'
  return ramp
}

function perHectare(zone: Zone) {
  const hectares = area(zone.polygon) / 10000
  return { inUse: num(zone.occupied / hectares), capacity: num(zone.capacity / hectares) }
}

function source(city: City, zone: Zone) {
  if (zone.building) return 'from floor area'
  const plan = densityPlan(city, zone)
  if (zone.density) return 'zone plan'
  if (plan && plan !== 'hold') return 'district plan'
  return 'from capacity'
}

export function densityReading(city: City, zone: Zone) {
  if (!develops(zone.use)) return ''
  const { inUse, capacity } = perHectare(zone)
  return (
    row('Land use', labels[densityBand(city, zone)] + ' · ' + source(city, zone)) +
    row('In use / capacity per ha', inUse + ' / ' + capacity)
  )
}

export function densityHint(city: City, id: number) {
  const zone = city.zones.find((z) => z.id === id)!
  const name = zone.name + ' · ' + zoneLabel(city, zone)
  if (!develops(zone.use)) return name
  const { inUse, capacity } = perHectare(zone)
  return (
    name + ' (' + source(city, zone) + ') · In use ' + inUse + '/ha · Capacity ' + capacity + '/ha'
  )
}
