import test from 'node:test'
import assert from 'node:assert/strict'
import { fromPixels, region, assemble } from '../src/terrain/import.ts'
import { grid, location, sample } from '../src/terrain/model.ts'

const centre = { x: -125, y: 90 }
const beijing = { lat: 39.918, lon: 116.38 }
const blank = () => new Uint8ClampedArray(4 * 256 * 256)

test('a metric crop stays within 25 tile pairs and wraps at the antimeridian', () => {
  for (const place of [beijing, { lat: 68, lon: -120 }, { lat: -82, lon: 179.9 }]) {
    for (const size of [1000, 8000, 16000, 50000, 200000]) {
      const plan = region(place, size)
      assert.ok(plan.tiles.length <= 25)
      assert.ok(plan.side <= 1024)
      assert.ok(Math.abs(plan.cell * plan.side - size) <= plan.cell / 2)
      assert.ok(plan.tiles.every((tile) => tile.x >= 0 && tile.x < 2 ** plan.zoom))
    }
  }
  const dateLine = region({ lat: 0, lon: 179.98 }, 30000)
  assert.ok(dateLine.tiles.some(({ x }) => x === 0))
  assert.ok(dateLine.tiles.some(({ x }) => x === 2 ** dateLine.zoom - 1))
  assert.throws(() => region({ lat: 85, lon: 5 }, 200000))
})

test('a crop spanning four tiles is stitched in geographic order even when tiles arrive out of order', async () => {
  const plan = region({ lat: 0, lon: 0 }, 1000)
  assert.equal(plan.tiles.length, 4)
  let progress = 0
  const map = await assemble(
    plan,
    centre,
    async (layer, tile) => {
      const rgba = blank()
      const east = tile.x >= 4096,
        south = tile.y >= 4096
      for (let i = 0; i < rgba.length; i += 4) {
        const bytes =
          layer === 'height'
            ? [128, 16 + Number(east) + 2 * Number(south), 128, 255]
            : south
              ? [5, 0, 249, 250]
              : [226, 0, 29, 26]
        rgba.set(bytes, i)
      }
      await new Promise((resolve) => setTimeout(resolve, east ? 2 : 10))
      return rgba
    },
    (done, total) => {
      assert.equal(total, 8)
      assert.ok(done >= progress)
      progress = done
    },
  )
  assert.equal(progress, 8)
  for (let i = 0; i < 4; i++) {
    const p = { x: centre.x + (i % 2 ? 100 : -100), y: centre.y + (i >= 2 ? 100 : -100) }
    assert.deepEqual(sample(map, p), { elevation: 16.5 + i, water: i >= 2 })
  }
  const geo = location(map, centre)!
  assert.ok(Math.abs(geo.lat) < 0.0001 && Math.abs(geo.lon) < 0.0001)
})

test('the requested world coordinate lies at the centre to within a native pixel', async () => {
  const plan = region(beijing, 8000)
  const map = await assemble(
    plan,
    centre,
    async () => blank(),
    () => {},
  )
  const geo = location(map, centre)!
  assert.ok(Math.abs(geo.lat - beijing.lat) < 0.0001 && Math.abs(geo.lon - beijing.lon) < 0.0001)
  assert.ok(sample(map, centre))
  assert.ok(!sample(map, { x: centre.x + 4500, y: centre.y }))
})

test('download failures reject the whole crop', async () => {
  const plan = region(beijing, 1000)
  await assert.rejects(
    assemble(
      plan,
      centre,
      async (layer) => {
        if (layer === 'water') throw new Error('HTTP 403')
        return blank()
      },
      () => {},
    ),
    /HTTP 403/,
  )
})

test('local layers map grey values to heights and white opaque pixels to water', () => {
  const pixels = new Uint8ClampedArray([
    0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255, 255, 255, 255, 0,
  ])
  const map = fromPixels(centre, 5000, 2, 2, -10, 245, pixels, pixels)
  const { heights, water } = grid(map)
  assert.equal(map.cell, 2500)
  assert.deepEqual(Array.from(heights), [-10, 118, 245, 245])
  assert.deepEqual(Array.from(water), [0, 1, 1, 0])
  assert.equal(location(map, centre), undefined)
})

test('isolated rooftop spikes in online elevations are attenuated before grades are sampled', async () => {
  const plan = region({ lat: 0, lon: 0 }, 2000)
  const map = await assemble(
    plan,
    centre,
    async (layer, tile) => {
      const rgba = blank()
      if (layer === 'height') {
        for (let i = 0; i < rgba.length; i += 4) rgba.set([128, 10, 0, 255], i)
        if (tile.x === 4096 && tile.y === 4096) rgba.set([128, 80, 0, 255], 0)
      }
      return rgba
    },
    () => {},
  )
  const elevations = grid(map).heights
  assert.ok(Math.max(...elevations) < 15)
  assert.equal(Math.min(...elevations), 10)
})
