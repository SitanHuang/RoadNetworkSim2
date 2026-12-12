// Source geometry for the Chicago preset. Only the geographic window in
// the stamped terrain is projected. TIGER stores points as longitude first.
import { readFile } from 'node:fs/promises'
import { pointAt } from '../src/terrain/model.ts'

export async function* features(dir, layer, map) {
  const file = dir + '/tl_2025_17031_' + layer
  const dbf = await readFile(file + '.dbf'),
    shp = await readFile(file + '.shp')
  const header = dbf.readUInt16LE(8),
    stride = dbf.readUInt16LE(10)
  const fields = {}
  let column = 1
  for (let pos = 32; pos < header - 1; pos += 32) {
    const name = dbf.toString('ascii', pos, pos + 11).split('\0')[0],
      size = dbf[pos + 16]
    fields[name] = [column, column + size]
    column += size
  }
  let offset = 100
  for (let i = 0; i < dbf.readUInt32LE(4); i++) {
    const row = header + i * stride
    const value = (name) =>
      dbf.toString('utf8', row + fields[name][0], row + fields[name][1]).trim()
    const start = offset + 8
    offset = start + shp.readInt32BE(offset + 4) * 2
    if (
      shp.readDoubleLE(start + 20) < -87.79 ||
      shp.readDoubleLE(start + 4) > -87.55 ||
      shp.readDoubleLE(start + 28) < 41.79 ||
      shp.readDoubleLE(start + 12) > 41.99
    )
      continue
    const count = shp.readInt32LE(start + 36),
      total = shp.readInt32LE(start + 40)
    const parts = []
    for (let part = 0; part < count; part++) {
      const first = shp.readInt32LE(start + 44 + 4 * part)
      const end = part + 1 === count ? total : shp.readInt32LE(start + 48 + 4 * part)
      const points = []
      for (let j = first; j < end; j++) {
        const pos = start + 44 + 4 * count + 16 * j
        points.push(pointAt(map, { lon: shp.readDoubleLE(pos), lat: shp.readDoubleLE(pos + 8) }))
      }
      parts.push(points)
    }
    yield { name: value('FULLNAME'), kind: value('MTFCC'), parts }
  }
}

// Inland shadows between towers can resemble open water in the satellite
// mask. Keep the connected lake and rasterise the mapped inland waters.
export async function chicagoWater(dir, map, source) {
  const { cols, rows, cell } = map
  const water = new Uint8Array(source.length)
  const lake = new Set([cols - 1])
  for (const n of lake) {
    water[n] = 1
    for (const i of [n - 1, n + 1, n - cols, n + cols]) {
      if (source[i] && Math.abs((n % cols) - (i % cols)) <= 1) lake.add(i)
    }
  }
  for await (const { parts } of features(dir, 'areawater', map)) {
    const spans = Array.from({ length: rows }, () => [])
    for (const ring of parts)
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1],
          b = ring[i]
        const first = Math.ceil((Math.min(a.y, b.y) - map.y) / cell - 0.5)
        const end = Math.ceil((Math.max(a.y, b.y) - map.y) / cell - 0.5)
        for (let y = Math.max(0, first); y < Math.min(rows, end); y++) {
          const t = (map.y + (y + 0.5) * cell - a.y) / (b.y - a.y)
          spans[y].push((a.x + (b.x - a.x) * t - map.x) / cell)
        }
      }
    for (const [y, x] of spans.entries()) {
      x.sort((a, b) => a - b)
      for (let i = 0; i < x.length; i += 2) {
        const first = Math.max(0, Math.ceil(x[i] - 0.5)),
          end = Math.min(cols, Math.ceil(x[i + 1] - 0.5))
        for (let k = first; k < end; k++) water[y * cols + k] = 1
      }
    }
  }
  return water
}
