import type { City, Point, PolicyRule, Road, VehicleKind, Zone } from './model.ts'
import { bounds, SpatialIndex } from './space.ts'
import { inside } from './geometry.ts'

export const names: Record<VehicleKind, string> = {
  car: 'Private car',
  truck: 'Truck',
  bus: 'Bus',
  taxi: 'Taxi',
  service: 'Service vehicle',
}
export const bits: Record<VehicleKind, number> = { car: 1, truck: 2, bus: 4, taxi: 8, service: 16 }

export function size(kind: VehicleKind = 'car') {
  return kind === 'truck' || kind === 'bus' ? 12 : kind === 'service' ? 6 : 5
}

export function restricted(rule: PolicyRule, hour: number) {
  if (rule.from === rule.to) return true
  return rule.from < rule.to
    ? hour >= rule.from && hour < rule.to
    : hour >= rule.from || hour < rule.to
}

function crosses(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

function intersects(road: Road, z: Zone) {
  if (road.tunnel) return false
  if (z.frontage === road.id) return true
  if (road.bridge) return false
  const line = road.points,
    p = z.polygon
  for (let i = 0; i < line.length; i++) {
    if (inside(p, line[i])) return true
    if (i)
      for (let j = 0; j < p.length; j++)
        if (crosses(line[i - 1], line[i], p[j], p[(j + 1) % p.length])) return true
  }
  return false
}

export function rules(city: City) {
  const map = new Map<number, PolicyRule[]>()
  const zones = city.zones.filter((z) => z.policy?.exclude.length)
  const spatial = new SpatialIndex<Zone>()
  for (const z of zones) spatial.insert(z, bounds(z.polygon))
  for (const road of city.roads) {
    const applicable: PolicyRule[] = []
    if (road.policy?.exclude.length) applicable.push(road.policy)
    if (zones.length)
      for (const z of spatial.within(bounds(road.points))) {
        if (intersects(road, z)) applicable.push(z.policy!)
      }
    if (applicable.length) map.set(road.id, applicable)
  }
  return map
}

export function vehicleFor(purpose: string, draw: number): VehicleKind {
  if (
    purpose === 'Regional' ||
    purpose === 'Through' ||
    purpose === 'Outbound' ||
    purpose === 'Inbound'
  )
    return draw < 0.1 ? 'truck' : draw < 0.14 ? 'taxi' : 'car'
  if (purpose === 'Flight') return draw < 0.55 ? 'taxi' : 'car'
  if (purpose === 'Hospital' && draw < 0.08) return 'service'
  if (purpose === 'School' && draw < 0.025) return 'bus'
  return draw < 0.035 ? 'taxi' : 'car'
}
