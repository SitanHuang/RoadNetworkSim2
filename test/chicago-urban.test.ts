import assert from 'node:assert/strict'
import test from 'node:test'
import { populatedChicago } from '../src/city/chicago-urban.ts'
import { growthBalance } from '../src/city/development.ts'
import { preset } from '../src/presets/index.ts'
import { Game } from '../src/city/game.ts'
import { Random } from '../src/core/demand.ts'
import type { City } from '../src/core/model.ts'
import { bounds } from '../src/core/space.ts'
import { center } from '../src/core/geometry.ts'
import { sample, dryConnection } from '../src/terrain/model.ts'

test('urban Chicago adds occupied districts on the existing road and rail networks', () => {
  const original = preset('chicago')
  const urban = populatedChicago()
  assert.deepEqual(urban.roads, original.roads)
  assert.deepEqual(urban.transit, original.transit)
  assert.equal(growthBalance(original).residents, 50520)
  const { residents, ratio } = growthBalance(urban)
  assert.ok(residents > 150000)
  assert.ok(ratio > 0.85 && ratio < 1.2)
  assert.deepEqual(
    urban.zones.filter((z) => z.use === 'stadium'),
    original.zones.filter((z) => z.use === 'stadium'),
  )
  assert.ok(urban.zones.every((z) => z.capacity >= z.occupied && z.occupied > 0))
  assert.equal(new Set(urban.zones.map((z) => z.name)).size, urban.zones.length)
})

test('each new district has a dry site, a road entrance and a walk to a station', () => {
  const city = populatedChicago()
  const game = new Game(city)
  const count = preset('chicago').zones.length
  const additions = city.zones.slice(count)
  assert.ok(additions.length >= 30)
  for (const [i, zone] of additions.entries()) {
    const box = bounds(zone.polygon)
    for (const other of city.zones.slice(0, count + i)) {
      const b = bounds(other.polygon)
      assert.ok(
        box.right <= b.left || box.left >= b.right || box.bottom <= b.top || box.top >= b.bottom,
        zone.name + ' overlaps ' + other.name,
      )
    }
    for (const p of [...zone.polygon, center(zone.polygon)])
      assert.equal(sample(city.terrain, p)?.water, false, zone.name)
    for (let j = 0; j < zone.polygon.length; j++)
      assert.ok(
        dryConnection(city.terrain, zone.polygon[j], zone.polygon[(j + 1) % zone.polygon.length]),
        zone.name,
      )
    assert.ok(game.sim.demand.driveways.get(zone.id)!.length > 0, zone.name)
    assert.ok(game.sim.demand.gates.get(zone.id)!.length > 0, zone.name)
    assert.ok(game.sim.transit.network.approaches(zone.id).size > 0, zone.name)
  }
})

test('morning trips increase in volume and cover more origins at the same demand setting', () => {
  function morning(city: City) {
    const { sim } = new Game(city)
    const trips = sim.demand.generate(7.75 * 3600, 300, 0.7, new Random(7331))
    const districts = new Set(trips.filter((trip) => trip.source > 0).map((trip) => trip.source))
    return { count: trips.length, origins: districts.size }
  }
  const original = morning(preset('chicago'))
  const urban = morning(populatedChicago())
  assert.ok(urban.count > 2 * original.count)
  assert.ok(urban.origins > original.origins + 20)
})
