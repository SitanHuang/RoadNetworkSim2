import { initialCapacity, type Density } from '../city/density.ts'
import { nameDistrict, nameNew } from '../city/names.ts'
import { Random } from '../core/demand.ts'
import { center, distance, mix } from '../core/geometry.ts'
import { emptyCity, type City, type Point, type Use } from '../core/model.ts'
import { addRoad } from '../core/network.ts'
import { raster } from '../terrain/model.ts'
import { service, type Mode, type Stop } from '../transit/model.ts'

export const point = (x: number, y: number): Point => ({ x, y })
export type Origin = {
  title: string
  label: string
  demand: number
  build: (survey: Survey) => { history: string; question: string; crossing: string }
}

type Ward = {
  name: string
  columns: number
  rows: number
  depth: (i: number) => number
  position: (i: number, j: number) => Point
  use: (i: number, j: number) => Use | undefined
  avenue?: { row?: number; column?: number }
  density?: Density
  jitter?: number
}

const roots = [
  'Ash',
  'Red',
  'Hart',
  'Wind',
  'Green',
  'Moss',
  'Whit',
  'Oak',
  'Elm',
  'Cran',
  'Kings',
  'Rain',
  'Black',
  'Brent',
  'Hay',
  'Ravens',
  'Silver',
  'Fox',
  'Stan',
  'Clay',
]

export class Survey {
  readonly city: City
  private readonly rng: Random

  constructor(seed: number, suffix: string) {
    this.rng = new Random(seed)
    const town = this.pick(roots) + suffix
    this.city = emptyCity(town + ' · ' + seed)
    this.city.districts = []
    this.city.naming = 'en'
    this.city.boundary = 1
    this.city.walk = { enabled: true, share: 0.6, paths: [] }
    this.city.mobility = {}
  }
  int(min: number, max: number) {
    return min + Math.floor(this.rng.draw() * (max - min + 1))
  }
  pick<T>(list: readonly T[]) {
    return list[this.int(0, list.length - 1)]
  }

  // District edges meet the trunk roads at known coordinates. Only internal
  // intersections move, so that a new survey preserves the crossing sites.
  ward(w: Ward) {
    const { rows, columns } = w
    const spread = w.jitter ?? 14
    const net = Array.from({ length: rows + 1 }, (_, j) =>
      Array.from({ length: columns + 1 }, (_, i) => {
        const p = w.position(i, j)
        return i === 0 || j === 0 || i === columns || j === rows
          ? p
          : point(p.x + this.int(-spread, spread), p.y + this.int(-spread, spread))
      }),
    )
    const at = (i: number, j: number) => net[j][i]
    // Blocks extend away from the original waterfront, railway or belt.
    // Trace their outer boundary in reverse along the last developed block.
    const depth = Array.from({ length: columns }, (_, i) => w.depth(i))
    const polygon = [...net[0]]
    let height = 0
    for (let i = columns - 1; i >= 0; i--) {
      while (height < depth[i]) polygon.push(at(i + 1, ++height))
      while (height > depth[i]) polygon.push(at(i + 1, --height))
      polygon.push(at(i, height))
    }
    while (height > 1) polygon.push(at(0, --height))
    const city = this.city
    city.districts!.push({ id: city.next++, name: w.name, polygon })
    function street(path: Point[], avenue: boolean, position: string) {
      const roads = addRoad(city, path, avenue ? 'avenue' : 'street', {
        name: avenue ? w.name + position : '',
      })
      nameNew(city, roads)
    }
    net.forEach((row, j) => {
      let start = 0
      for (let i = 0; i <= columns; i++) {
        if (i < columns && depth[i] >= j) continue
        if (start < i) street(row.slice(start, i + 1), j === w.avenue?.row, ' Avenue')
        start = i + 1
      }
    })
    for (let i = 0; i <= columns; i++)
      street(
        net.slice(0, 1 + Math.max(depth[i - 1] ?? 0, depth[i] ?? 0)).map((row) => row[i]),
        i === w.avenue?.column,
        ' Road',
      )
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        if (j >= depth[i]) continue
        const use = w.use(i, j)
        if (!use) continue
        const corners = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
        const c = center(corners)
        const polygon = corners.map((p) => mix(p, c, Math.min(0.3, 24 / distance(c, p))))
        const density = w.density ?? 'high'
        const capacity = initialCapacity(polygon, use, density)
        const occupied = Math.round(
          capacity *
            (use === 'school' || use === 'hospital' || use === 'leisure'
              ? 1
              : this.int(64, 93) / 100),
        )
        const zone = { id: city.next++, name: '', polygon, capacity, occupied, use }
        nameDistrict(city, zone)
        city.zones.push(zone)
      }
    return at
  }

  link(
    name: string,
    path: Point[],
    kind: 'street' | 'avenue' | 'highway' = 'avenue',
    bridge = false,
  ) {
    addRoad(this.city, path, kind, { name, bridge })
  }

  gate(name: string, path: Point[], through: number, kind: 'avenue' | 'highway' = 'avenue') {
    this.link(name + ' Approach', path, kind)
    const node = this.city.nodes.find((n) => distance(n, path.at(-1)!) < 1)!
    node.gateway = { name, inbound: this.int(110, 210), outbound: this.int(70, 145), through }
  }

  line(
    name: string,
    mode: Mode,
    minutes: number,
    sites: (Point & { name: string; entrance?: Point })[],
  ) {
    const city = this.city
    const stops: Stop[] = sites.map((site) => ({
      id: city.next++,
      ...site,
      parking: mode === 'rail' ? 120 : 0,
      ...(mode === 'rail' ? { platform: mode, angle: 0 } : {}),
    }))
    const line = service(
      city.next++,
      name,
      mode,
      stops.map((s) => s.id),
    )
    line.headway = minutes * 60
    city.transit = { lines: [line], stops }
  }

  // The same surface should still be usable when the town grows beyond its gates.
  terrain(elevation: (x: number, y: number) => number) {
    const { nodes } = this.city
    const lowX = Math.min(...nodes.map((n) => n.x)),
      highX = Math.max(...nodes.map((n) => n.x))
    const lowY = Math.min(...nodes.map((n) => n.y)),
      highY = Math.max(...nodes.map((n) => n.y))
    const cell = 25
    const margin = 2000
    const x = lowX - margin,
      y = lowY - margin
    const cols = Math.ceil((highX - lowX + 2 * margin) / cell),
      rows = Math.ceil((highY - lowY + 2 * margin) / cell)
    const heights = new Float32Array(rows * cols),
      water = new Uint8Array(rows * cols)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const h = elevation(x + (i + 0.5) * cell, y + (j + 0.5) * cell)
        heights[j * cols + i] = Math.max(0, h)
        water[j * cols + i] = h < 0 ? 1 : 0
      }
    this.city.terrain = raster({ x, y, cols, rows, cell }, heights, water)
    this.city.terrain.contour = 20
  }
}

export const residential = [
  'housing',
  'housing',
  'housing',
  'housing',
  'housing',
  'retail',
  'housing',
] as const
export const centre = [
  'retail',
  'housing',
  'office',
  'office',
  'retail',
  'housing',
  'housing',
] as const
