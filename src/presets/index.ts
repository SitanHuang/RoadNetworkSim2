import { emptyCity } from '../core/model.ts'
import type { City } from '../core/model.ts'
import { raster } from '../terrain/model.ts'
import type { TerrainData } from '../terrain/model.ts'
import maps from './maps.json' with { type: 'json' }
import { chicago } from './chicago.ts'
import { installChicagoTransit } from './chicago-transit.ts'
import { Layout } from './layout.ts'
import { capital, sf, vegas } from './routes.ts'

export type Region = keyof typeof maps
const names = {
  sf: 'San Francisco',
  vegas: 'Las Vegas',
  capital: 'Beijing · Capital',
  chicago: 'Chicago',
}

// The shipped samples use deltas in quarter metres. A control byte below
// 128 repeats a level, while 255 introduces a signed 16-bit absolute level.
function terrain(id: Region): TerrainData {
  const { side, cell, elevation, water, lat, lon, zoom } = maps[id]
  const raw = atob(elevation),
    bits = atob(water)
  const h = new Float32Array(side * side),
    mask = new Uint8Array(h.length)
  let j = 0,
    level = 0
  for (let i = 0; i < raw.length;) {
    const code = raw.charCodeAt(i++)
    if (code < 128) {
      h.fill(level / 4, j, j + 1 + code)
      j += 1 + code
    } else {
      if (code === 255) level = raw.charCodeAt(i++) + ((raw.charCodeAt(i++) << 24) >> 16)
      else level += code - 191
      h[j++] = level / 4
    }
  }
  if (j !== h.length) throw new Error('Incomplete terrain preset.')
  for (let i = 0; i < h.length; i++) mask[i] = (bits.charCodeAt(i >> 3) >> (i & 7)) & 1
  const map = raster(
    { cols: side, rows: side, cell, x: (-side * cell) / 2, y: (-side * cell) / 2 },
    h,
    mask,
  )
  map.location = { lat, lon, zoom, sourceCell: cell }
  map.contour = { sf: 20, vegas: 20, capital: 10, chicago: 10 }[id]
  return map
}

export function preset(id: Region, empty = false): City {
  const city = emptyCity(names[id])
  city.terrain = terrain(id)
  if (empty) return city
  if (id === 'chicago') {
    chicago(city)
    installChicagoTransit(city)
  } else ({ sf, vegas, capital })[id](new Layout(city))
  return city
}
