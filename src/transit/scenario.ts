import type { City } from '../core/model.ts'
import { center } from '../core/geometry.ts'
import { service } from './model.ts'
import type { Stop } from './model.ts'

export function installTransit(city: City) {
  if (city.name !== 'Northmoor' || city.transit) return city
  const stops: Stop[] = []
  function junction(name: string, a: string, b: string, parking = 0) {
    const crossing = city.nodes.find((n) =>
      [a, b].every((road) =>
        city.roads.some((r) => r.name === road && (r.a === n.id || r.b === n.id)),
      ),
    )!
    const id = city.next++
    stops.push({ id, name, parking, x: crossing.x, y: crossing.y })
    return id
  }
  const western = junction('Westholme', 'Western Avenue', 'Outer Circle', 260)
  const linden = junction('Hollins', 'Western Avenue', 'Linden Circle')
  const mint = junction('The Mint', 'Western Avenue', 'Crescent')
  const east = junction('Exchange', 'Airport Way', 'Crescent')
  const beacon = junction('Beacon Hill', 'Northfield Avenue', 'Outer Circle', 90)
  const bazaar = junction('Bazaar', 'Northfield Avenue', 'Linden Circle')
  const north = junction('Northfield', 'Northfield Avenue', 'Crescent')
  const docket = junction('Docket Hill', 'Crown Avenue', 'Crescent')
  const airport = city.next++
  stops.push({
    id: airport,
    name: 'Skyport',
    parking: 0,
    ...center(city.zones.find((z) => z.use === 'airport')!.polygon),
  })
  const lines = [
    service(city.next++, 'M1 · Western', 'metro', [western, linden, mint, east]),
    service(city.next++, 'R1 · Airport', 'rail', [east, airport]),
    service(city.next++, 'B1 · Northfield', 'bus', [beacon, bazaar, north, docket, east]),
  ]
  lines[1].headway = 480
  city.transit = { lines, stops }
  return city
}
