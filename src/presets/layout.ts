import { addRoad } from '../core/network.ts'
import type { City, Kind, Point, Use } from '../core/model.ts'
import { curve, distance, mix, project } from '../core/geometry.ts'
import { pointAt } from '../terrain/model.ts'

export type Coordinate = [number, number]

export class Layout {
  private city: City
  constructor(city: City) {
    this.city = city
  }

  private point([lat, lon]: Coordinate): Point {
    return pointAt(this.city.terrain!, { lat, lon })
  }

  road(name: string, kind: Kind, coordinates: Coordinate[], bridge = false) {
    const p = coordinates.map((c) => this.point(c))
    // The waypoints are approximate. Tie street ends to nearby junctions
    // first, then to the nearest surface road.
    if (!bridge)
      for (const i of [0, p.length - 1]) {
        const origin = p[i]
        let gap = Math.min(340, 0.45 * distance(origin, p[i ? i - 1 : 1]))
        const node = this.city.nodes.find((n) => distance(n, origin) < 30)
        if (node) p[i] = { x: node.x, y: node.y }
        else
          for (const road of this.city.roads)
            if (!road.bridge) {
              const hit = project(road.points, origin)
              if (hit.distance < gap) {
                p[i] = hit.point
                gap = hit.distance
              }
            }
      }
    const path = [p[0]]
    for (let i = 1; i < p.length - 1; i++) {
      const a = distance(p[i - 1], p[i]),
        b = distance(p[i], p[i + 1])
      const r = Math.min(a * 0.36, b * 0.36, kind === 'highway' ? 270 : 110)
      path.push(...curve(mix(p[i], p[i - 1], r / a), p[i], mix(p[i], p[i + 1], r / b)))
    }
    path.push(p.at(-1)!)
    addRoad(this.city, path, kind, { name, bridge })
  }

  gateway(
    name: string,
    coordinates: Coordinate,
    inbound: number,
    outbound: number,
    through: number,
  ) {
    const p = this.point(coordinates)
    const node = this.city.nodes.find((n) => distance(p, n) < 1)
    if (!node) throw new Error('Missing boundary junction for ' + name)
    node.gateway = { name, inbound, outbound, through }
    node.name = name
  }

  district(name: string, use: Use, people: number, coordinates: Coordinate[], full = false) {
    const polygon = coordinates.map((c) => this.point(c))
    this.city.zones.push({
      id: this.city.next++,
      name,
      use,
      polygon,
      occupied: people,
      capacity: full ? people : Math.round(people * 1.65),
    })
  }
}
