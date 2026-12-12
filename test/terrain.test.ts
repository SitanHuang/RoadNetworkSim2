import test from 'node:test'
import assert from 'node:assert/strict'
import { gradeAt, profile, raster, sample, paint, grid, location } from '../src/terrain/model.ts'

const extent = { x: 100, y: 200, cell: 10, cols: 121, rows: 6 }
const n = extent.cols * extent.rows
const heights = Float32Array.from({ length: n }, (_, i) => (i % extent.cols) * 0.5 - 3)
const wet = Uint8Array.from(heights, (k) => (k >= 12 && k < 22 ? 1 : 0))
const relief = raster(extent, heights, wet)
const p = (x: number, y = 245) => ({ x, y })
const route = [p(105), p(1305)]
const close = (n: number, expected: number) =>
  assert.ok(Math.abs(n - expected) < 1e-6, n + ' differs from ' + expected)

test('height and water survive JSON export and structured cloning', () => {
  const cloned = JSON.parse(JSON.stringify(structuredClone(relief)))
  assert.deepEqual(sample(cloned, p(105)), { elevation: -3, water: false })
  assert.deepEqual(sample(cloned, p(110)), { elevation: -2.75, water: false })
  assert.deepEqual(sample(cloned, p(410)), { elevation: 12.25, water: true })
  assert.equal(sample(cloned, p(90)), undefined)
  assert.equal(sample(undefined, p(300)), undefined)
  assert.equal(profile(undefined, route), undefined)
  assert.equal(gradeAt(undefined, 100), 0)
  assert.equal(
    grid(cloned).water.reduce((a, b) => a + b, 0),
    120,
  )
})

test('grades use metres along the road and follow the direction of travel', () => {
  const s = profile(relief, route)!
  close(s.water, 200)
  close(s.rise, 60)
  close(s.climb, 60)
  close(s.descent, 0)
  close(s.maxGrade, 0.05)
  close(gradeAt(s, 510), 0.05)
  close(gradeAt(s, 510, true), -0.05)
  const outAndBack = profile(relief, [p(105), p(1305), p(105)])!
  close(gradeAt(outAndBack, 1800), -0.05)
  close(gradeAt(outAndBack, 300, true), 0.05)
  close(outAndBack.rise, 0)
  close(outAndBack.water, 400)
})

test('overpasses interpolate between their ends, outside tiles have no artificial drop', () => {
  const sharp = Float32Array.from(heights, (h) => Math.abs(h - 27))
  const hill = raster(extent, sharp, wet)
  const s = profile(hill, route, true)!
  close(s.maxGrade, 0)
  close(s.water, 200)
  close(profile(hill, [p(-2500), p(50)])?.maxGrade ?? 0, 0)
  const partly = profile(hill, [p(-1000), p(500)])!
  close(gradeAt(partly, 100), 0)
  assert.ok(partly.maxGrade <= 0.051)
})

test('water, dry land and elevation edits replace a layer without mutating undo state', () => {
  const poly = [p(190, 210), p(260, 210), p(260, 255), p(190, 255)]
  const lake = paint(relief, poly, 'water')
  assert.equal(sample(lake, p(210))!.water, true)
  assert.equal(sample(relief, p(210))!.water, false)
  assert.equal(sample(paint(lake, poly, 'land'), p(210))!.water, false)
  close(sample(paint(lake, poly, 'level', 138), p(210))!.elevation, 138)
  assert.throws(() =>
    paint(
      lake,
      poly.map(({ x, y }) => p(x + 10000, y)),
      'water',
    ),
  )
})

test('online region placement is metric at the centre, west is negative and y increases southward', () => {
  const map = { ...relief, location: { lat: 39.9, lon: 116.4, zoom: 12 } }
  const middle = p(map.x + (map.cols * map.cell) / 2, map.y + (map.rows * map.cell) / 2)
  const origin = location(map, middle)!
  close(origin.lat, map.location.lat)
  close(origin.lon, map.location.lon)
  const sw = location(map, p(middle.x - 100, middle.y + 100))!
  assert.ok(sw.lon < origin.lon && sw.lat < origin.lat)
})

test('a WGS 84 tie point can align a scaled crop without changing its metre width', async () => {
  const { pointAt, anchor } = await import('../src/terrain/model.ts')
  const map = { ...relief, cell: 13, location: { lat: 40, lon: 179.999, zoom: 12, sourceCell: 20 } }
  const world = { x: 1290, y: 257 }
  const geo = location(map, world)!
  const snapped = pointAt(map, geo)!
  close(snapped.x, world.x)
  close(snapped.y, world.y)
  const moved = anchor(map, geo, p(800, -250))
  close(moved.cell, map.cell)
  const result = location(moved, p(800, -250))!
  close(result.lat, geo.lat)
  close(result.lon, geo.lon)
  close(sample(moved, p(800, -250))!.elevation, sample(map, world)!.elevation)
  assert.throws(() => anchor(map, { lat: -34, lon: 115 }, world), /outside/)
})
