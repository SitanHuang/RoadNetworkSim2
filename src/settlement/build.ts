import { RailReserve } from './rail.ts'
import type { City } from '../core/model.ts'
import { length } from '../core/geometry.ts'
import { addRoad } from '../core/network.ts'
import { develop, type Policy } from '../city/growth.ts'
import { nameExtension } from '../city/names.ts'
import { buildable, type Proposal } from './plan.ts'

export type Expansion = { road: number; anchor: string; time: number; blocks: number }
export type Settlement = { remaining: number; recent: Expansion[]; message?: string }

export function affordable(plan: Proposal, policy: Policy) {
  return policy.mode !== 'budget' || policy.balance >= Math.ceil(length(plan.points) * 100)
}

export function construct(city: City, plan: Proposal, time: number): Expansion {
  const count = city.zones.length
  const roads = []
  for (let i = 1; i < plan.points.length; i++) {
    const pieces = addRoad(city, plan.points.slice(i - 1, i + 1), 'street')
    nameExtension(city, pieces)
    roads.push(...pieces)
  }
  develop(city, roads)
  const rail = new RailReserve(city)
  const added = new Set(city.zones.slice(count))
  city.zones = city.zones.filter(
    (zone) =>
      !added.has(zone) ||
      (zone.polygon.every((p) => buildable(city, p, plan.policy)) && rail.lotFits(zone.polygon)),
  )
  return { road: roads[0].id, anchor: plan.anchor, time, blocks: city.zones.length - count }
}
