import type { Road } from '../core/model.ts'

export type Detail = 'auto' | 'individual' | 'roads'

export function individual(zoom: number, detail: Detail) {
  return detail === 'individual' || (detail === 'auto' && zoom * 7 >= 1.4)
}

// Use the share of directional storage occupied by stationary vehicles.
// A single stop should not colour kilometres of nearly empty road.
export function corridorShade(queue: number, length: number, lanes: number, occupied = queue * 7) {
  const share = occupied / (length * lanes)
  if (queue < 2 || share < 0.04) return
  return share > 0.4 ? '#bd3a20' : share > 0.18 ? '#da7027' : '#d9a540'
}

export function baseWidth(kind: string, lanes: number) {
  const base = kind === 'highway' ? 3.8 : kind === 'avenue' ? 2.2 : kind === 'street' ? 1 : 1.25
  return base + lanes * (kind === 'street' ? 0.33 : 0.46)
}
export function width(road: Road, z: number, lanesVisible = false) {
  const lanes = road.lanes * (road.oneWay ? 1 : 2)
  const w = baseWidth(road.kind, lanes)
  const metric = (lanes * 3.5 + 1.2) * z
  const overview = w * Math.min(1.45, Math.pow(z / 0.3, 0.42))
  if (lanesVisible) return Math.max(metric, w * 1.85)
  const detail = Math.min(1, Math.max(0, (z - 0.46) / 0.8))
  return Math.max(
    road.kind === 'highway' ? 1.3 : road.kind === 'avenue' ? 0.8 : 0.42,
    overview + (metric - overview) * detail,
  )
}
