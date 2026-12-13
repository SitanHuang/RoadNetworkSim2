import { curve } from '../src/core/geometry.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { develop, frontage, zoneStreetSide } from '../src/city/growth.ts'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { OpenSet } from '../src/core/search.ts'

function block() {
  const city = emptyCity('Diagonal')
  const points = Array.from({ length: 9 }, (_, i) => ({ x: 10000 + 4 * i, y: 10000 + (5 * i) / 8 }))
  const [road] = addRoad(city, points, 'street')
  const [west] = addRoad(city, [points[0], { x: 9500, y: 10000 }], 'street')
  addRoad(city, [points[8], { x: 9950, y: 9900 }, points[0]], 'street')
  frontage(city, west, 'housing', 1, -1)
  frontage(city, west, 'retail', 1, 1)
  return { city, road }
}

test('street-side replacement at a rounded trim point yields a finite commercial frontage', () => {
  const { city, road } = block()
  const original = frontage(city, road, 'housing', 1, 1)
  const zone = zoneStreetSide(city, road, 'retail', 2, { x: 10015, y: 10010 })
  assert.ok(!city.zones.includes(original))
  assert.ok(zone.polygon.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))
  assert.ok(Number.isFinite(zone.capacity))
  const game = new Game(city)
  assert.ok(Number.isFinite(game.access.get(zone.id)))
})

test('automatic zoning on new roads uses the same safe trim on both sides', () => {
  const { city, road } = block()
  city.zones = []
  develop(city, [road])
  const lots = city.zones.filter((z) => z.frontage === road.id)
  assert.equal(lots.length, 2)
  assert.ok(lots.every((z) => Number.isFinite(z.capacity)))
})

test('invalid access costs cannot be repeatedly queued around a road cycle', (t) => {
  const { city } = block()
  city.zones[1].occupied = NaN
  const offer = OpenSet.prototype.offer
  t.mock.method(
    OpenSet.prototype,
    'offer',
    function (this: OpenSet, ...args: Parameters<typeof offer>) {
      assert.ok(Number.isFinite(args[1]))
      return offer.apply(this, args)
    },
  )
  new Game(city)
})

test('repeated zoning on a bend replaces only the clicked side', () => {
  const city = emptyCity()
  const [road] = addRoad(
    city,
    curve({ x: 0, y: 0 }, { x: 200, y: 200 }, { x: 400, y: 0 }),
    'street',
  )
  const inside = frontage(city, road, 'housing', 2, -1)
  frontage(city, road, 'housing', 2, 1)
  for (let i = 0; i < 2; i++) {
    zoneStreetSide(city, road, 'retail', 2, { x: 200, y: 115 })
    assert.deepEqual(
      city.zones.map((z) => z.use),
      ['housing', 'retail'],
    )
    assert.equal(city.zones[0], inside)
  }
})

test('the far edge of a tight bend cannot change the assigned street side', () => {
  const city = emptyCity()
  const [road] = addRoad(city, curve({ x: 0, y: 0 }, { x: 16, y: 185 }, { x: 32, y: 0 }), 'street')
  const inside = frontage(city, road, 'housing', 2, -1)
  frontage(city, road, 'housing', 2, 1)
  zoneStreetSide(city, road, 'retail', 2, { x: 16, y: 104.5 })
  assert.ok(city.zones.includes(inside))
  assert.equal(city.zones.length, 2)
})
