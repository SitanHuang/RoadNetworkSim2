import type { City } from '../core/model.ts'
import { gatewayLabel, updateExternalDemand } from './boundary.ts'
import { renameGenerated, type Generated, type Naming } from './names.ts'

type Label =
  | { type: 'line'; id: number; name?: string; color?: string }
  | { type: 'stop' | 'district'; id: number; name: string }
  | { type: 'node'; id: number; name?: string }
  | { type: 'road'; id: number; name: string; generated?: Generated }
  | { type: 'zone' | 'gateway'; id: number; name: string; automatic?: boolean }

type Language = { type: 'naming'; naming?: Naming; labels?: Record<number, string> }
export type Metadata = Label | Language

type Fields = {
  name?: string
  color?: string
  generated?: Generated
  automatic?: boolean
}

function target(city: City, change: Label): Fields {
  const match = ({ id }: { id: number }) => id === change.id
  switch (change.type) {
    case 'line':
      return city.transit!.lines.find(match)!
    case 'district':
      return city.districts!.find(match)!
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

// Generating a name again can produce a different suffix after a road has been
// upgraded. Keep the previous labels in undo history for that reason.
function applyLanguage(city: City, change: Language): Language {
  const labels: Record<number, string> = {}
  const previous = city.naming
  if (change.naming === undefined) delete city.naming
  else city.naming = change.naming
  for (const item of [...city.roads, ...city.zones]) {
    if (!item.generated || item.generated.label !== item.name) continue
    labels[item.id] = item.name
    if (change.labels) {
      item.name = change.labels[item.id]
      item.generated = { group: item.generated.group, label: item.name }
    }
  }
  if (!change.labels) renameGenerated(city)
  return { type: 'naming', naming: previous, labels }
}

function relabelGateways(city: City) {
  for (const node of city.nodes) {
    if (!node.gateway?.automatic) continue
    const road = city.roads.find((r) => r.a === node.id || r.b === node.id)!
    node.gateway.name = gatewayLabel(node, road)
  }
}

/** Apply a batch in place and return the batch needed to undo it. */
export function applyMetadata(city: City, changes: Metadata[]): Metadata[] {
  const inverse = changes.map((change) => {
    if (change.type === 'naming') return applyLanguage(city, change)
    const item = target(city, change)
    const restore = { ...change }
    for (const key of ['name', 'color', 'generated', 'automatic'] as const) {
      if (key in restore) exchange(item, restore, key)
    }
    return restore
  })
  if (city.boundary && changes.some((c) => c.type === 'road' || c.type === 'naming'))
    relabelGateways(city)
  if (changes.some((c) => c.type === 'gateway' && 'automatic' in c)) updateExternalDemand(city)
  return inverse.reverse()
}
