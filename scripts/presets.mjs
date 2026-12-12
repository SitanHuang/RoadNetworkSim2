import { readFile, writeFile } from 'node:fs/promises'
import { chicagoWater } from './cook-county.mjs'
import { grid } from '../src/terrain/model.ts'

// Repack city exports. Each must contain an unscaled World import.
const files = process.argv.slice(2)
if (files.length !== 5)
  throw new Error(
    'Pass the San Francisco, Las Vegas, Beijing and Chicago exports followed by the directory of extracted Cook County shapefiles.',
  )

async function pack(map, side, cook) {
  const { water: source, heights } = grid(map)
  const water = cook ? await chicagoWater(cook, map, source) : source
  const scale = map.cols / side
  const mask = new Uint8Array(Math.ceil((side * side) / 8))
  const bytes = []
  let last = 0,
    same = 0
  function flush() {
    if (same) bytes.push(same - 1)
    same = 0
  }
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const index = y * side + x
      let land = 0,
        wet = 0,
        sum = 0,
        bed = 0
      for (let j = Math.round(y * scale); j < Math.round((y + 1) * scale); j++)
        for (let i = Math.round(x * scale); i < Math.round((x + 1) * scale); i++) {
          const n = j * map.cols + i
          if (water[n]) {
            wet++
            bed += heights[n]
          } else {
            land++
            sum += heights[n]
          }
        }
      // Average heights from the majority surface to keep low seabed values
      // out of the shoreline. Ties go to water to keep narrow channels open.
      if (wet >= land) mask[index >> 3] |= 1 << (index & 7)
      const h = Math.round(4 * (wet >= land ? bed / wet : sum / land))
      const diff = h - last
      if (!diff) {
        if (++same === 128) flush()
      } else {
        flush()
        if (Math.abs(diff) <= 63) bytes.push(diff + 191)
        else bytes.push(255, h & 255, (h >> 8) & 255)
      }
      last = h
    }
  flush()
  const cell = map.cell * scale
  return {
    lat: map.location.lat,
    lon: map.location.lon,
    zoom: map.location.zoom,
    side,
    cell,
    elevation: Buffer.from(bytes).toString('base64'),
    water: Buffer.from(mask).toString('base64'),
  }
}

const data = {}
for (const [index, key] of ['sf', 'vegas', 'capital', 'chicago'].entries()) {
  const map = JSON.parse(await readFile(files[index], 'utf8')).state.city.terrain
  data[key] = key === 'chicago' ? await pack(map, map.cols, files[4]) : await pack(map, 352)
}
await writeFile('src/presets/maps.json', JSON.stringify(data) + '\n')
