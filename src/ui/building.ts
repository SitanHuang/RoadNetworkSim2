import type { Zone } from '../core/model.ts'
import { buildingArea, forms } from '../city/buildings.ts'
import { btn, input, num, row, select } from './html.ts'

const types = {
  block: 'Ordinary lots',
  ...Object.fromEntries(Object.entries(forms).map(([kind, form]) => [kind, form.label])),
}

export function buildingPicker(zone: Zone) {
  if (zone.frontage || !['office', 'housing', 'retail'].includes(zone.use)) return ''
  const b = zone.building
  const picker = select('building', 'Building', b?.kind ?? 'block', types)
  if (!b) return picker
  const { footprint, gross, perPlace } = buildingArea(zone)
  const unit = zone.use === 'housing' ? 'resident' : 'job'
  return (
    picker +
    input('floors', 'Floors', b.floors, `min="1" max="${forms[b.kind].maxFloors}"`) +
    input('coverage', 'Site coverage (%)', b.coverage, 'min="10" max="80"') +
    row('Footprint', num(footprint) + ' m²') +
    row('Floor area', num(gross) + ' m²') +
    row('Capacity', num(zone.capacity) + ' ' + unit + (zone.capacity === 1 ? '' : 's')) +
    `<p>${perPlace} m² per ${unit}. Changes preserve the occupied share. ${btn('help/buildings', 'Building guide', 'ref')}</p>`
  )
}
