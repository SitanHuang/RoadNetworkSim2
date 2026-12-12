import type { Point } from '../core/model.ts'
import { raster } from './grid.ts'
import type { TerrainData } from './grid.ts'
import { sideLimit, tileSize } from './projection.ts'
import type { Region, Tile } from './projection.ts'
import { assemble } from './tiles.ts'
import type { Layer, Progress } from './tiles.ts'

export { assemble } from './tiles.ts'
export { region } from './projection.ts'

const sources = {
  height: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/',
  water: 'https://storage.googleapis.com/water-world/tiles2024/occurrence/',
}

function pixels(bitmap: ImageBitmap, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h).data
}

export async function downloadTerrain(
  plan: Region,
  centre: Point,
  abort: AbortController,
  progress: Progress,
) {
  async function read(layer: Layer, tile: Tile) {
    const url = sources[layer] + plan.zoom + '/' + tile.x + '/' + tile.y + '.png'
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(20000)])
    const response = await fetch(url, {
      signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok)
      throw new Error(
        (layer === 'water' ? 'JRC water' : 'Mapzen elevation') +
          ' tile unavailable (HTTP ' +
          response.status +
          ').',
      )
    const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' })
    try {
      return pixels(bitmap, tileSize, tileSize)
    } finally {
      bitmap.close()
    }
  }
  try {
    return await assemble(plan, centre, read, progress)
  } finally {
    abort.abort()
  }
}

export function fromPixels(
  centre: Point,
  width: number,
  cols: number,
  rows: number,
  min: number,
  max: number,
  height?: Uint8ClampedArray,
  mask?: Uint8ClampedArray,
): TerrainData {
  const heights = new Float32Array(cols * rows),
    water = new Uint8Array(heights.length)
  const cell = width / cols
  for (let i = 0; i < heights.length; i++) {
    heights[i] = height ? min + (height[i * 4] * (max - min)) / 255 : min
    if (mask) water[i] = Number(mask[i * 4] >= 128 && mask[i * 4 + 3] >= 128)
  }
  return raster(
    { x: centre.x - width / 2, y: centre.y - (rows * cell) / 2, cols, rows, cell },
    heights,
    water,
  )
}

export async function importTerrain(
  centre: Point,
  width: number,
  min: number,
  max: number,
  height?: File,
  mask?: File,
) {
  const elevation = height && (await createImageBitmap(height, { colorSpaceConversion: 'none' }))
  let water: ImageBitmap | undefined
  try {
    water = mask && (await createImageBitmap(mask, { colorSpaceConversion: 'none' }))
    if (
      elevation &&
      water &&
      (elevation.width !== water.width || elevation.height !== water.height)
    )
      throw new Error('Use images with the same pixel dimensions for elevation and water.')
    const source = elevation ?? water
    const scale = source ? Math.min(1, sideLimit / Math.max(source.width, source.height)) : 1
    const cols = source ? Math.max(1, Math.round(source.width * scale)) : 512
    const rows = source ? Math.max(1, Math.round(source.height * scale)) : 512
    return fromPixels(
      centre,
      width,
      cols,
      rows,
      min,
      max,
      elevation && pixels(elevation, cols, rows),
      water && pixels(water, cols, rows),
    )
  } finally {
    elevation?.close()
    water?.close()
  }
}
