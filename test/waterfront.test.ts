import test from 'node:test'
import assert from 'node:assert/strict'
import { dryConnection, raster, sample } from '../src/terrain/model.ts'
import { addRoad } from '../src/core/network.ts'
import { develop, district, frontage } from '../src/city/growth.ts'
import { streetLots } from '../src/core/frontage.ts'
import { emptyCity } from '../src/core/model.ts'
import { center } from '../src/core/geometry.ts'

const p = (x: number, y: number) => ({ x, y })
const bay = [p(0, 0), p(600, 0)]
function coastline(wet: (x: number, y: number) => boolean) {
  const box = { x: 0, y: -80, cell: 2, cols: 300, rows: 80 }
  const water = Uint8Array.from({ length: box.cols * box.rows }, (_, i) =>
    Number(wet((i % box.cols) * 2 + 1, Math.floor(i / box.cols) * 2 - 79)),
  )
  const c = emptyCity()
  c.terrain = raster(box, new Float32Array(water.length), water)
  return c
}

test('a dry connection can start outside the map but cannot cross a one-cell canal', () => {
  const city = coastline((x, y) => x === 301 && y > -30)
  assert.ok(!dryConnection(city.terrain, p(-100, 0), p(700, 0)))
  assert.ok(!dryConnection(city.terrain, p(301, 0), p(301, 0)))
  assert.ok(dryConnection(city.terrain, p(-100, -50), p(700, -50)))
  assert.ok(dryConnection(undefined, p(100, 0), p(600, 0)))
})

test('automatic frontage skips wet banks while continuing along dry stretches', () => {
  const c = coastline((x, y) => y > 4 && x < 350)
  develop(c, addRoad(c, bay, 'street'))
  assert.equal(c.zones.length, 2)
  const north = c.zones.find((z) => center(z.polygon).y < 0)!
  const south = c.zones.find((z) => center(z.polygon).y > 0)!
  assert.ok(south.capacity < north.capacity / 2)
  assert.ok(south.polygon.every((p) => p.x >= 350))
  assert.ok(!c.zones.some((z) => z.polygon.some((p) => sample(c.terrain, p)?.water)))
})

test('manual side assignment needs a dry bank and no bridge, ramp or expressway access', () => {
  const c = coastline((_, y) => y > 5)
  const [r] = addRoad(c, bay, 'street')
  assert.throws(() => frontage(c, r, 'housing', 1, 1), /dry/)
  assert.throws(() => frontage(c, { ...r, kind: 'highway' }, 'housing', 1, -1))
  assert.throws(() => frontage(c, { ...r, bridge: true }, 'housing', 1, -1))
  assert.equal(c.zones.length, 0)
  assert.ok(frontage(c, r, 'housing', 1, -1))
})

test('driveways are grouped by bank, with no access to lots on the far side of water', () => {
  const c = coastline((x, y) => x >= 190 && x < 340 && y > 6)
  const [r] = addRoad(c, bay, 'street')
  const z = district(c, [p(0, -50), p(600, -50), p(600, 50), p(0, 50)], 'housing', 1)
  const { lots, access } = streetLots(c)
  const driveways = access.get(z.id)!
  assert.ok(lots.get(z.id)!.every((l) => l.y < 0 || l.x < 190 || l.x >= 340))
  assert.ok(driveways.some((d) => d.edge === r.id && d.x < 190))
  assert.ok(driveways.some((d) => d.edge === r.id && d.x >= 340))
  assert.ok(driveways.some((d) => d.edge === -r.id))
  assert.ok(driveways.length < lots.get(z.id)!.length / 2)
})

test('nearest-district fallback cannot connect a driveway across water', () => {
  const c = coastline((_, y) => y > 34 && y < 42)
  addRoad(c, bay, 'street')
  const z = district(c, [p(50, 45), p(550, 45), p(550, 65), p(50, 65)], 'retail', 1)
  assert.equal(streetLots(c).lots.get(z.id)!.length, 0)
})

test('a long developed district has fewer curb accesses on avenues and no lots on neighboring roads', () => {
  function block(kind: 'avenue' | 'street') {
    const c = emptyCity()
    const [r] = addRoad(c, bay, kind)
    addRoad(c, [p(0, 25), p(600, 25)], 'street')
    const z = district(c, [p(0, -50), p(600, -50), p(600, 50), p(0, 50)], 'housing', 1)
    const { lots, access } = streetLots(c)
    const buildings = lots.get(z.id)!.filter((l) => l.road === r.id)
    assert.ok(buildings.length)
    assert.ok(buildings.every((l) => l.side === -1))
    return access.get(z.id)!.filter((d) => Math.abs(d.edge) === r.id).length
  }
  assert.ok(block('avenue') < block('street'))
})
