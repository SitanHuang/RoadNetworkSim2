import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity, type City } from '../src/core/model.ts'
import { defaults, develop, district, grow } from '../src/city/growth.ts'
import { developmentReport } from '../src/city/growth-report.ts'
import { Game } from '../src/city/game.ts'
import { densityPlan, densityBand, initialCapacity, setDensity } from '../src/city/density.ts'
import { corridor } from './fixture.ts'

const hectare = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]
function cbd(city: City) {
  city.districts = [
    {
      id: city.next++,
      name: 'CBD',
      development: 'high',
      polygon: [
        { x: -100, y: -100 },
        { x: 550, y: -100 },
        { x: 550, y: 200 },
        { x: -100, y: 200 },
      ],
    },
  ]
  return city.districts[0]
}

test('zoning preserves explicit tiers while unlabeled sites are shaded by capacity per hectare', () => {
  const city = emptyCity()
  for (const [i, level] of (['low', 'medium', 'high'] as const).entries()) {
    const zone = district(city, hectare, 'housing', i + 1)
    assert.equal(zone.density, level)
    assert.equal(zone.capacity, [30, 90, 240][i])
    zone.occupied = 0
    delete zone.density
    assert.equal(densityBand(city, zone), level)
  }
  assert.equal(initialCapacity(hectare, 'office', 'high'), 480)
})

test('a district sets a default for new zones and future expansion, without evicting occupants', () => {
  const city = emptyCity()
  const d = cbd(city)
  const zone = district(city, hectare, 'housing', 0)
  assert.equal(zone.capacity, 240)
  assert.equal(zone.density, undefined)
  const game = new Game(city)
  game.access.set(zone.id, 0.85)
  const limit = () => developmentReport(game).districts[0].plan.limit
  assert.equal(limit(), 356)
  d.development = 'low'
  assert.equal(limit(), 240)
  assert.equal(zone.occupied, 96)
  setDensity(zone, 'medium')
  assert.equal(densityPlan(city, zone), 'medium')
  assert.equal(zone.capacity, 240)
  setDensity(zone, 'inherit')
  assert.equal(densityPlan(city, zone), 'low')
})

test('new frontage follows its district and hold suppresses automatic additions and growth', () => {
  const city = corridor()
  city.zones = []
  const d = cbd(city)
  develop(city, [city.roads[0]])
  assert.equal(city.zones.length, 2)
  for (const zone of city.zones) {
    assert.equal(zone.capacity, initialCapacity(zone.polygon, zone.use, 'high'))
    assert.equal(zone.density, undefined)
  }
  d.development = 'hold'
  const snapshot = structuredClone(city.zones)
  grow(city, defaults(), 300, new Map(city.zones.map((z) => [z.id, 1])))
  assert.deepEqual(city.zones, snapshot)
  city.zones = []
  develop(city, [city.roads[0]])
  assert.equal(city.zones.length, 0)
})

test('a zone override changes the ceiling without changing installed capacity, including after undo and reload', () => {
  const city = emptyCity()
  cbd(city)
  const home = district(city, hectare, 'housing', 1)
  const game = new Game(city)
  const limit = () => {
    game.access.set(home.id, 1)
    return developmentReport(game).districts[0].plan.limit
  }
  assert.equal(limit(), 118)
  game.edit((c) => setDensity(c.zones[0], 'high'))
  assert.equal(limit(), 356)
  assert.equal(game.city.zones[0].capacity, 30)
  assert.equal(Game.load(structuredClone(game.save())).city.zones[0].density, 'high')
  game.undo()
  assert.equal(limit(), 118)
})

test('a district rename leaves active traffic and the previous layout intact', () => {
  const city = corridor()
  const d = cbd(city)
  const game = new Game(city)
  const graph = game.sim.graph
  game.metadata({ type: 'district', id: d.id, name: 'West end' })
  assert.equal(d.name, 'West end')
  assert.equal(game.sim.graph, graph)
  assert.equal(game.revision, 0)
  game.undo()
  assert.equal(d.name, 'CBD')
})
