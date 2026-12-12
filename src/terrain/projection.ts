import type { Point } from '../core/model.ts'
import type { TerrainData } from './grid.ts'
import { sample } from './grid.ts'

export const sideLimit = 1024
export const tileSize = 256
export type Tile = { x: number; y: number; left: number; top: number }

export const radius = 6378137
const rad = Math.PI / 180

export function location(map: TerrainData | undefined, p: Point) {
  if (!map?.location) return
  const { lat, lon, sourceCell = map.cell } = map.location
  const factor = sourceCell / (map.cell * radius * Math.cos(lat * rad))
  const dx = (p.x - map.x - (map.cell * map.cols) / 2) * factor
  const dy = (p.y - map.y - (map.cell * map.rows) / 2) * factor
  return {
    lon: ((lon + dx / rad + 540) % 360) - 180,
    lat: Math.atan(Math.sinh(Math.asinh(Math.tan(lat * rad)) - dy)) / rad,
  }
}

type Geographic = { lat: number; lon: number }

export function pointAt(map: TerrainData, geo: Geographic) {
  if (!map.location) throw new Error('Choose a georeferenced region first.')
  const { lat, lon, sourceCell = map.cell } = map.location
  const scale = (radius * Math.cos(lat * rad) * map.cell) / sourceCell
  const mercator = (degrees: number) => Math.asinh(Math.tan(degrees * rad))
  return {
    x: map.x + (map.cols * map.cell) / 2 + (((geo.lon - lon + 540) % 360) - 180) * rad * scale,
    y: map.y + (map.rows * map.cell) / 2 + (mercator(lat) - mercator(geo.lat)) * scale,
  }
}

export function anchor(map: TerrainData, geo: Geographic, p: Point) {
  const current = pointAt(map, geo)
  if (!sample(map, current)) throw new Error('These coordinates are outside the terrain region.')
  return { ...map, x: map.x + p.x - current.x, y: map.y + p.y - current.y }
}

// Local distances in a Web Mercator crop use the scale at its centre.
// Snap the crop boundary to source pixels so that no resampling is needed.
export function region(point: Geographic, metres: number) {
  const parallel = 2 * Math.PI * radius * Math.cos(point.lat * rad)
  const zoom = Math.min(13, Math.floor(Math.log2((sideLimit * parallel) / (metres * tileSize))))
  const count = 2 ** zoom,
    size = tileSize * count
  const side = Math.round((metres * size) / parallel)
  const x0 = Math.round((size * (point.lon + 180)) / 360 - side / 2)
  const y0 = Math.round(
    (size * (1 - Math.asinh(Math.tan(point.lat * rad)) / Math.PI)) / 2 - side / 2,
  )
  if (y0 < 0 || y0 + side > size)
    throw new Error('Move the centre away from the pole or choose a smaller area.')
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y0 + side / 2)) / size))) / rad
  const lon = ((((x0 + side / 2) / size) * 360 + 360) % 360) - 180
  const cell = parallel / size
  const tiles: Tile[] = []
  for (let y = Math.floor(y0 / tileSize); y * tileSize < y0 + side; y++) {
    for (let x = Math.floor(x0 / tileSize); x * tileSize < x0 + side; x++) {
      tiles.push({ x: (x + count) % count, y, left: x * tileSize - x0, top: y * tileSize - y0 })
    }
  }
  return { zoom, lat, lon, cell, side, tiles }
}

export type Region = ReturnType<typeof region>
