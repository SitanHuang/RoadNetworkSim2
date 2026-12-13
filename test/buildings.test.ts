import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { Graph } from '../src/core/routes.ts'
import { Demand, Random } from '../src/core/demand.ts'
import { defaults, district, grow, growthBalance } from '../src/city/growth.ts'
import { Game } from '../src/city/game.ts'
import { setBuilding, resizeBuilding, clearBuilding } from '../src/city/buildings.ts'
import { densityBand } from '../src/city/density.ts'
import { corridor } from './fixture.ts'

const rectangle = [
  { x: 0, y: 0 },
  { x: 60, y: 0 },
  { x: 60, y: 50 },
  { x: 0, y: 50 },
]

test('an office tower uses the polygon area, coverage and floor count once per job', () => {
  const city = emptyCity()
  const site = district(city, rectangle, 'housing', 1)
  site.occupied = site.capacity / 2
  site.name = 'Upper Quay'
  site.abandoned = true
  site.construction = 200
  setBuilding(site, 'tower')
  resizeBuilding(site, { floors: 12, coverage: 25 })
  assert.equal(site.name, 'Upper Quay')
  assert.equal(site.use, 'office')
  assert.equal(site.capacity, 600)
  assert.equal(site.occupied, 300)
  assert.equal(growthBalance(city).jobs, 300)
  assert.equal(site.abandoned, undefined)
  assert.equal(site.construction, undefined)
  assert.equal(densityBand(city, site), 'high')
  resizeBuilding(site, { floors: 16 })
  assert.equal(site.occupied, 400)
  assert.equal(site.capacity, 800)
  clearBuilding(city, site, 'housing')
  assert.equal(site.building, undefined)
  assert.equal(site.capacity, 9)
  assert.equal(site.occupied, 4.5)
  assert.ok(!site.capacityLocked)
})

test('an apartment courtyard responds to access while its floor area stays fixed', () => {
  const city = emptyCity()
  const site = district(city, rectangle, 'housing', 2)
  setBuilding(site, 'courtyard')
  resizeBuilding(site, { floors: 6, coverage: 50 })
  assert.equal(site.capacity, Math.round(9000 / 33.7))
  const start = site.occupied
  grow(city, defaults(), 86400, new Map([[site.id, 1]]))
  assert.ok(site.occupied > start)
  const peak = site.occupied
  grow(city, defaults(), 86400, new Map([[site.id, 0]]))
  assert.ok(site.occupied < peak)
  assert.equal(site.capacity, Math.round(9000 / 33.7))
  assert.equal(site.construction, undefined)
})

test('occupied offices and shops use their ordinary demand streams once', () => {
  for (const kind of ['tower', 'arcade'] as const) {
    const city = corridor()
    const site = city.zones[1]
    setBuilding(site, kind)
    const sample = () =>
      new Demand(city, new Graph(city)).generate(
        (kind === 'tower' ? 8 : 11) * 3600,
        3600,
        1,
        new Random(5),
      )
    const trips = sample()
    assert.ok(trips.length > 0)
    assert.ok(trips.every((t) => t.purpose === (kind === 'tower' ? 'Work' : 'Shopping')))
    const occupied = site.occupied
    site.occupied = 0
    assert.equal(sample().length, 0)
    site.occupied = occupied
    delete site.building
    assert.deepEqual(sample(), trips)
  }
})

test('building conversions survive save, undo and redo with the same zone ID', () => {
  const city = emptyCity()
  const site = district(city, rectangle, 'housing', 2)
  const game = new Game(city)
  game.edit((c) => setBuilding(c.zones[0], 'arcade'))
  const arcade = game.city.zones[0]
  assert.equal(arcade.capacity, Math.round(3600 / 21.9))
  assert.equal(arcade.id, site.id)
  const loaded = Game.load(structuredClone(game.save()))
  assert.deepEqual(loaded.city.zones[0].building, arcade.building)
  game.undo()
  assert.deepEqual(game.city.zones[0], site)
  game.undo(true)
  assert.deepEqual(game.city.zones[0], arcade)
})
