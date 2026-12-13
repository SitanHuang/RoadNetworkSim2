import type { City, Point, Zone } from '../core/model.ts'
import { center, project } from '../core/geometry.ts'
import { bounds } from '../core/space.ts'
import { grid, type TerrainData } from '../terrain/grid.ts'
import { activeLinks } from '../region/options.ts'

export type Hub = {
  id: number
  kind: 'rail' | 'dock'
  line?: number
  stop?: number
  exit?: number
  point: Point
  berth?: Point
}

const sea = new WeakMap<TerrainData, Uint8Array>()

// Flood from the map edge once per immutable raster. Two cells touching
// at a corner do not form a shipping channel.
function outsideWater(map: TerrainData) {
  const known = sea.get(map)
  if (known) return known
  const { cols, rows } = map
  const { water } = grid(map)
  const connected = new Uint8Array(water.length)
  const queue = new Int32Array(water.length)
  let count = 0
  function include(i: number) {
    if (water[i] && !connected[i]) {
      connected[i] = 1
      queue[count++] = i
    }
  }
  for (let x = 0; x < cols; x++) {
    include(x)
    include((rows - 1) * cols + x)
  }
  for (let y = 0; y < rows; y++) {
    include(y * cols)
    include(y * cols + cols - 1)
  }
  for (let i = 0; i < count; i++) {
    const p = queue[i]
    if (p % cols) include(p - 1)
    if (p % cols < cols - 1) include(p + 1)
    if (p >= cols) include(p - cols)
    if (p + cols < water.length) include(p + cols)
  }
  sea.set(map, connected)
  return connected
}

export function berth(map: TerrainData | undefined, site: Zone) {
  if (!map) return
  const { cols, rows, cell, x, y } = map
  const box = bounds(site.polygon, 100)
  const water = outsideWater(map)
  const ring = [...site.polygon, site.polygon[0]]
  let best = 100,
    position
  for (
    let j = Math.max(0, Math.floor((box.top - y) / cell));
    j < rows && j * cell + y <= box.bottom;
    j++
  )
    for (
      let i = Math.max(0, Math.floor((box.left - x) / cell));
      i < cols && i * cell + x <= box.right;
      i++
    ) {
      if (!water[j * cols + i]) continue
      const p = { x: x + (i + 0.5) * cell, y: y + (j + 0.5) * cell }
      const gap = project(ring, p).distance
      if (gap <= best) {
        best = gap
        position = p
      }
    }
  return position
}

export function railHub(city: City, site: Zone): Hub | undefined {
  const plan = city.transit
  if (!plan) return
  const point = center(site.polygon)
  const ring = [...site.polygon, site.polygon[0]]
  let best = 220,
    hub
  for (const market of city.markets ?? []) {
    for (const link of activeLinks(city, market)) {
      if (link.kind !== 'rail') continue
      const line = plan.lines.find((l) => l.id === link.ref)!
      if (!line.enabled) continue
      for (const stop of plan.stops) {
        if (stop.id === link.stop || !line.stops.includes(stop.id)) continue
        const gap = project(ring, stop).distance
        if (gap <= best) {
          best = gap
          hub = {
            id: site.id,
            kind: 'rail' as const,
            line: line.id,
            stop: stop.id,
            exit: link.stop,
            point,
          }
        }
      }
    }
  }
  return hub
}

export function hubs(city: City) {
  const result: Hub[] = []
  for (const site of city.zones) {
    if (site.use !== 'industry' || !site.hub) continue
    if (site.hub === 'rail') {
      const rail = railHub(city, site)
      if (rail) result.push(rail)
    } else {
      const position = berth(city.terrain, site)
      if (position)
        result.push({ id: site.id, kind: 'dock', point: center(site.polygon), berth: position })
    }
  }
  return result
}
