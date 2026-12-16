import type { Game } from '../city/game.ts'
import type { Zone } from '../core/model.ts'
import { direct } from './accounts.ts'
import { business } from './enterprise.ts'

const purchases = { ...direct.industry, housing: direct.industry.households }

type LoadingPoint = { orders: number; imports: number; supply: number }

// Assign each customer to the least costly reachable loading point. A factory
// with several driveways divides its remaining output across their orders.
export function goodsBalance(game: Game, householdScale: number, commitments: number) {
  const points = new Map<number, LoadingPoint>()
  const factories: Zone[] = []
  let imports = 0,
    households = 0,
    firms = 0
  for (const zone of game.city.zones) {
    const { use, occupied } = zone
    if (use === 'industry' && !zone.hub && occupied > 0) factories.push(zone)
    if (use !== 'housing' && use !== 'office' && use !== 'retail') continue
    const amount = occupied * purchases[use] * (use === 'housing' ? householdScale : 1)
    if (use === 'housing') households += amount
    else firms += amount
    const reading = game.land.readings.get(zone.id)
    const access = reading?.importAccess ?? 0
    imports += amount * access
    if (!reading?.loadingPoint) continue
    const point = points.get(reading.loadingPoint) ?? { orders: 0, imports: 0, supply: 0 }
    const reachable = amount * (reading.supplierAccess ?? 0)
    point.orders += reachable
    point.imports += reachable * access
    points.set(reading.loadingPoint, point)
  }
  const orders = households + firms
  // Dispatched exports have priority. Remaining factory output is shared
  // pro rata by local customers, industrial inputs and other final buyers.
  const share = orders ? orders / (orders + commitments) : 0
  for (const zone of factories) {
    const gates = game.land.readings.get(zone.id)?.loadingPoints ?? []
    let total = 0
    for (const id of gates) total += points.get(id)?.orders ?? 0
    if (!total) continue
    const firm = game.policy.economy === false ? undefined : business(zone)
    const supply =
      share * Math.max(0, zone.occupied * (firm?.productivity ?? 1) - (firm?.orders ?? 0))
    for (const id of gates) {
      const point = points.get(id)
      if (point) point.supply += (supply * point.orders) / total
    }
  }
  let local = 0
  for (const point of points.values()) {
    const served = Math.min(point.supply, point.orders)
    local += served
    if (point.orders) imports -= point.imports * (served / point.orders)
  }
  const imported = Math.max(0, imports)
  return { orders, households, firms, local, imported, unfilled: orders - local - imported }
}
