import type { City } from '../core/model.ts'
import { gatewayLabel, updateExternalDemand } from './boundary.ts'
import type { Generated } from './names.ts'

export type Metadata =
  | { type: 'line'; id: number; name?: string; color?: string }
  | { type: 'stop'; id: number; name: string }
  | { type: 'node'; id: number; name?: string }
  | { type: 'road'; id: number; name: string; generated?: Generated }
  | { type: 'zone' | 'gateway'; id: number; name: string; automatic?: boolean }

type Fields = {
  name?: string
  color?: string
  generated?: Generated
  automatic?: boolean
}

function target(city: City, change: Metadata): Fields {
  const match = ({ id }: { id: number }) => id === change.id
  switch (change.type) {
    case 'line':
      return city.transit!.lines.find(match)!
    case 'stop':
      return city.transit!.stops.find(match)!
    case 'node':
      return city.nodes.find(match)!
    case 'road':
      return city.roads.find(match)!
    case 'zone':
      return city.zones.find(match)!
    case 'gateway':
      return city.nodes.find(match)!.gateway!
  }
}

// Missing keys are left alone. An explicit undefined removes an optional
// field, so undo can restore an unlabelled node or the default line colour.
function exchange<K extends keyof Fields>(item: Fields, change: Fields, key: K) {
  const previous = item[key]
  if (change[key] === undefined) delete item[key]
  else item[key] = change[key]
  change[key] = previous
}

/** Apply a batch in place and return the batch needed to undo it. */
export function applyMetadata(city: City, changes: Metadata[]): Metadata[] {
  let gateways = false
  const inverse = changes.map((change) => {
    const item = target(city, change)
    const restore = { ...change }
    for (const key of ['name', 'color', 'generated', 'automatic'] as const) {
      if (key in restore) exchange(item, restore, key)
    }
    if (change.type === 'road' && city.boundary) {
      const road = city.roads.find((r) => r.id === change.id)!
      for (const id of [road.a, road.b]) {
        const node = city.nodes.find((n) => n.id === id)!
        if (node.gateway?.automatic) node.gateway.name = gatewayLabel(node, road)
      }
    }
    if (change.type === 'gateway' && 'automatic' in change) gateways = true
    return restore
  })
  if (gateways) updateExternalDemand(city)
  return inverse.reverse()
}
