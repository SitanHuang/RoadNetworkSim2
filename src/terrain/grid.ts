import type { Point } from '../core/model.ts'
import { inside } from '../core/geometry.ts'
import { bounds } from '../core/space.ts'

export interface Extent extends Point {
  cols: number
  rows: number
  cell: number
}

export interface TerrainData extends Extent {
  elevation: string
  water: string
  location?: { lat: number; lon: number; zoom: number; sourceCell?: number }
  relief: number
  contour: number
}

export type Paint = 'water' | 'land' | 'level'

function encode(bytes: Uint8Array) {
  const chunks = []
  for (let i = 0; i < bytes.length; i += 8192)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)))
  return btoa(chunks.join(''))
}

// Heights are stored in quarter metres with an offset for land below sea level.
// Plain strings survive JSON and structured cloning without a custom save codec.
export function raster(box: Extent, heights: Float32Array, water: Uint8Array): TerrainData {
  const n = box.cols * box.rows
  const levels = new Uint8Array(2 * n)
  const mask = new Uint8Array(Math.ceil(n / 8))
  for (let i = 0; i < n; i++) {
    const h = Math.max(0, Math.min(65535, 4096 + Math.round(heights[i] * 4)))
    levels[2 * i] = h & 255
    levels[2 * i + 1] = h >> 8
    if (water[i]) mask[i >> 3] |= 1 << (i & 7)
  }
  return { relief: 0.6, contour: 50, ...box, elevation: encode(levels), water: encode(mask) }
}

const cache = new WeakMap<TerrainData, { heights: Float32Array; water: Uint8Array }>()

export function grid(map: TerrainData) {
  const known = cache.get(map)
  if (known) return known
  const n = map.cols * map.rows
  const heights = new Float32Array(n),
    water = new Uint8Array(n)
  const terrain = atob(map.elevation),
    mask = atob(map.water)
  for (let i = 0; i < n; i++) {
    heights[i] = (terrain.charCodeAt(2 * i) + terrain.charCodeAt(2 * i + 1) * 256 - 4096) / 4
    water[i] = (mask.charCodeAt(i >> 3) >> (i & 7)) & 1
  }
  const samples = { heights, water }
  cache.set(map, samples)
  return samples
}

export function sample(map: TerrainData | undefined, p: Point) {
  if (!map) return
  const { cols, rows, cell } = map
  const u = (p.x - map.x) / cell,
    v = (p.y - map.y) / cell
  if (u < 0 || u >= cols || v < 0 || v >= rows) return
  const { heights, water } = grid(map)
  const x = Math.max(0, u - 0.5),
    y = Math.max(0, v - 0.5)
  const i = Math.floor(x),
    j = Math.floor(y),
    fx = x - i,
    fy = y - j
  const a = j * cols + i,
    b = i + 1 < cols ? a + 1 : a,
    below = j + 1 < rows ? cols : 0
  const top = heights[a] * (1 - fx) + heights[b] * fx
  const bottom = heights[a + below] * (1 - fx) + heights[b + below] * fx
  return {
    elevation: top * (1 - fy) + bottom * fy,
    water: !!water[Math.floor(v) * cols + Math.floor(u)],
  }
}

// Walk the water mask from one cell boundary to the next. A line touching a
// single corner of a wet cell without crossing its interior stays dry.
export function dryConnection(map: TerrainData | undefined, a: Point, b: Point) {
  if (!map) return true
  return visitWater(map, a, b)
}

export function visitWater(
  map: TerrainData,
  a: Point,
  b: Point,
  onWater?: (start: number, end: number) => void,
) {
  const { cols, rows, cell } = map
  const x = (a.x - map.x) / cell,
    y = (a.y - map.y) / cell
  const dx = (b.x - a.x) / cell,
    dy = (b.y - a.y) / cell
  let start = 0,
    end = 1
  if (dx) {
    start = Math.max(start, ((dx > 0 ? 0 : cols) - x) / dx)
    end = Math.min(end, ((dx > 0 ? cols : 0) - x) / dx)
  }
  if (dy) {
    start = Math.max(start, ((dy > 0 ? 0 : rows) - y) / dy)
    end = Math.min(end, ((dy > 0 ? rows : 0) - y) / dy)
  }
  if (start > end) return true
  const { water } = grid(map)
  let i = Math.floor(x + dx * start),
    j = Math.floor(y + dy * start)
  const sx = Math.sign(dx),
    sy = Math.sign(dy)
  let dry = true
  for (;;) {
    const nextX = dx ? (i + (dx > 0 ? 1 : 0) - x) / dx : Infinity
    const nextY = dy ? (j + (dy > 0 ? 1 : 0) - y) / dy : Infinity
    const until = Math.min(nextX, nextY, end)
    if (until > start && i >= 0 && i < cols && j >= 0 && j < rows && water[j * cols + i]) {
      if (!onWater) return false
      onWater(start, until)
      dry = false
    }
    if (until >= end) return dry
    start = until
    if (nextX <= nextY) i += sx
    if (nextY <= nextX) j += sy
  }
}

export function paint(map: TerrainData, polygon: Point[], kind: Paint, height = 0) {
  const layer = grid(map)
  const heights = layer.heights.slice(),
    water = layer.water.slice()
  const pixels = polygon.map((p) => ({ x: (p.x - map.x) / map.cell, y: (p.y - map.y) / map.cell }))
  const { left, right, top, bottom } = bounds(pixels)
  const startX = Math.max(0, Math.floor(left)),
    endX = Math.min(map.cols, Math.ceil(right))
  const startY = Math.max(0, Math.floor(top)),
    endY = Math.min(map.rows, Math.ceil(bottom))
  let changed = false
  for (let j = startY; j < endY; j++)
    for (let i = startX; i < endX; i++) {
      if (!inside(pixels, { x: i + 0.5, y: j + 0.5 })) continue
      const k = j * map.cols + i
      if (kind === 'level') heights[k] = height
      else water[k] = kind === 'water' ? 1 : 0
      changed = true
    }
  if (!changed) throw new Error('Draw a larger polygon inside the terrain boundary.')
  return raster(map, heights, water)
}
