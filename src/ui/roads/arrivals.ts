import type { Arrivals } from '../../junctions/arrivals.ts'
import { num } from '../html.ts'

export const arrivalDefinition =
  'At fixed signals, arrival times are projected at the posted speed from a point up to 120 m before the stop line. Trips ending on the approach and vehicles entering beyond that point are omitted.'

export function arrivalShare(row?: Arrivals) {
  return row?.arrivals ? ((100 * row.onGreen) / row.arrivals).toFixed(1) + '%' : '—'
}

export function greenShare(row: Arrivals) {
  return row.arrivals ? ((100 * row.expectedGreen) / row.arrivals).toFixed(1) + '%' : '—'
}

export function arrivalCount(row: Arrivals) {
  return num(row.onGreen) + ' of ' + num(row.arrivals)
}

export function arrivalHint(row?: Arrivals) {
  return row?.arrivals
    ? arrivalCount(row) +
        ' on green · ' +
        arrivalShare(row) +
        ' vs ' +
        greenShare(row) +
        ' green time'
    : 'No fixed-signal detections recorded'
}

export function arrivalCell(row?: Arrivals) {
  return (
    '<td title="' + arrivalHint(row) + '. ' + arrivalDefinition + '">' + arrivalShare(row) + '</td>'
  )
}
