import type { Edge } from '../../core/routes.ts'
import { btn } from '../html.ts'

export function bearing(edge: Edge) {
  const angle = Math.atan2(edge.to.y - edge.from.y, edge.to.x - edge.from.x)
  const compass = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
  return compass[(8 + Math.round((4 * angle) / Math.PI)) % 8]
}

export function heading(edge: Edge) {
  return bearing(edge) + ' → ' + edge.to.id
}

export function junction(edge: Edge) {
  return btn('node-id/' + edge.to.id, heading(edge), 'ref', 'Inspect junction ' + edge.to.id)
}
