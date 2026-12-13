import type { City, Point } from '../core/model.ts'
import { distance } from '../core/geometry.ts'
import type { Market, MarketLink } from './model.ts'

type Option = { label: string; link: Omit<MarketLink, 'id'> }

export function options(city: City): Option[] {
  const choices: Option[] = []
  for (const node of city.nodes)
    if (node.gateway)
      choices.push({
        label: 'Road · ' + node.gateway.name,
        link: { kind: 'road', ref: node.id, minutes: 25 },
      })
  for (const line of city.transit?.lines ?? []) {
    if (line.loop || line.mode === 'bus' || line.stops.length < 2) continue
    for (const id of [line.stops[0], line.stops.at(-1)!]) {
      const stop = city.transit!.stops.find((s) => s.id === id)
      if (stop)
        choices.push({
          label: (line.mode === 'rail' ? 'Rail' : 'Metro') + ' · ' + line.name + ' · ' + stop.name,
          link: {
            kind: line.mode,
            ref: line.id,
            stop: id,
            minutes: line.mode === 'metro' ? 15 : 20,
          },
        })
    }
  }
  for (const zone of city.zones)
    if (zone.use === 'airport')
      choices.push({
        label: 'Air · ' + zone.name,
        link: { kind: 'air', ref: zone.id, minutes: 110, seats: 1200 },
      })
  return choices
}

// Retain a broken link in the plan so an undo or repair can restore it.
// Service hours and the availability of seats are evaluated at departure.
export function activeLinks(city: City, market: Market) {
  return market.links.filter((link) => {
    if (link.kind === 'road') return city.nodes.some((n) => n.id === link.ref && n.gateway)
    if (link.kind === 'air') return city.zones.some((z) => z.id === link.ref && z.use === 'airport')
    const line = city.transit?.lines.find((l) => l.id === link.ref)
    return (
      line &&
      line.mode === link.kind &&
      !line.loop &&
      line.stops.length >= 2 &&
      (line.stops[0] === link.stop || line.stops.at(-1) === link.stop) &&
      city.transit!.stops.some((s) => s.id === link.stop)
    )
  })
}

export function suggest(city: City) {
  const markets: Market[] = []
  const roads = new Map<Point, Market>()
  for (const { link } of options(city)) {
    const add = (name: string, profile: Market['profile'], inbound: number, outbound: number) => {
      const market: Market = { id: city.next++, name, profile, inbound, outbound, links: [] }
      markets.push(market)
      return market
    }
    let market: Market | undefined
    if (link.kind === 'road') {
      const node = city.nodes.find((n) => n.id === link.ref)!
      const gate = node.gateway!
      market = add(
        gate.name,
        'commuter',
        Math.round(5 * gate.inbound),
        Math.round(5 * gate.outbound),
      )
      roads.set(node, market)
    } else if (link.kind === 'air') {
      const airport = city.zones.find((z) => z.id === link.ref)!
      market = add(
        airport.name + (city.naming === 'zh' ? ' · 远程' : ' · Long distance'),
        'intercity',
        450,
        450,
      )
    } else {
      const stop = city.transit!.stops.find((s) => s.id === link.stop)!
      let nearest = 2000
      for (const [point, candidate] of roads) {
        if (candidate.links.some((l) => l.ref === link.ref)) continue
        const gap = distance(point, stop)
        if (gap < nearest) {
          nearest = gap
          market = candidate
        }
      }
      market ??= add(
        stop.name + (city.naming === 'zh' ? '方向' : ' corridor'),
        link.kind === 'rail' ? 'intercity' : 'commuter',
        300,
        200,
      )
    }
    market.links.push({ ...link, id: city.next++ })
  }
  return markets
}
