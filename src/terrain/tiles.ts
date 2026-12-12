import type { Point } from '../core/model.ts'
import { raster } from './grid.ts'
import { tileSize } from './projection.ts'
import type { Region, Tile } from './projection.ts'

export type Layer = 'water' | 'height'
export type Progress = (done: number, total: number) => void
type ReadTile = (layer: Layer, tile: Tile) => Promise<Uint8ClampedArray>

// Elevated structures in a surface model can create fictitious short climbs.
// Smooth online heights within each bank so that bathymetry stays out of roads.
function smoothElevations(heights: Float32Array, water: Uint8Array, side: number, cell: number) {
  const radius = Math.min(side - 1, Math.round(45 / cell))
  if (!radius) return
  const temp = new Float32Array(heights.length)
  function pass(input: Float32Array, output: Float32Array, stride: number) {
    for (let j = 0; j < side; j++) {
      let start = 0
      const base = stride === 1 ? j * side : j
      while (start < side) {
        let end = start + 1
        while (end < side && water[base + stride * start] === water[base + stride * end]) end++
        let sum = 0,
          left = start,
          right = start
        for (let i = start; i < end; i++) {
          while (right <= i + radius && right < end) sum += input[base + stride * right++]
          while (left < i - radius) sum -= input[base + stride * left++]
          output[base + stride * i] = sum / (right - left)
        }
        start = end
      }
    }
  }
  for (let i = 0; i < 2; i++) {
    pass(heights, temp, 1)
    pass(temp, heights, side)
  }
}

function writeTile(
  layer: Layer,
  tile: Tile,
  rgba: Uint8ClampedArray,
  side: number,
  heights: Float32Array,
  water: Uint8Array,
) {
  const { left, top } = tile
  for (let j = Math.max(0, -top); j < Math.min(tileSize, side - top); j++) {
    for (let i = Math.max(0, -left); i < Math.min(tileSize, side - left); i++) {
      const k = 4 * (j * tileSize + i),
        index = (j + top) * side + i + left
      if (layer === 'height') {
        heights[index] = rgba[k] * 256 + rgba[k + 1] + rgba[k + 2] / 256 - 32768
      } else {
        // Keep the blue, high-opacity part of JRC's occurrence palette.
        water[index] = Number(rgba[k + 3] >= 150 && rgba[k + 2] > rgba[k])
      }
    }
  }
}

export async function assemble(plan: Region, centre: Point, read: ReadTile, progress: Progress) {
  const { zoom, lat, lon, side, cell, tiles } = plan
  const water = new Uint8Array(side * side),
    heights = new Float32Array(water.length)
  let next = 0,
    done = 0
  const total = tiles.length * 2
  progress(done, total)
  async function worker() {
    while (next < total) {
      const job = next++
      const layer = job % 2 ? 'water' : 'height'
      const tile = tiles[Math.floor(job / 2)]
      const rgba = await read(layer, tile)
      writeTile(layer, tile, rgba, side, heights, water)
      progress(++done, total)
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, total) }, worker))
  const half = (cell * side) / 2
  smoothElevations(heights, water, side, cell)
  const terrain = raster(
    { x: centre.x - half, y: centre.y - half, cols: side, rows: side, cell },
    heights,
    water,
  )
  terrain.location = { zoom, lat, lon, sourceCell: cell }
  return terrain
}
