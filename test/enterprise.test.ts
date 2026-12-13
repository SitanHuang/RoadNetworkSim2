import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyCity } from '../src/core/model.ts'
import { addRoad } from '../src/core/network.ts'
import { district, defaults } from '../src/city/growth.ts'
import { growthBalance, growthTarget } from '../src/city/development.ts'
import { Game } from '../src/city/game.ts'
import { compete, productivity } from '../src/economy/enterprise.ts'
import { Random } from '../src/core/demand.ts'

function works() {
  const city = emptyCity('Export town')
  addRoad(
    city,
    [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
    ],
    'street',
  )
  addRoad(
    city,
    [
      { x: 300, y: 0 },
      { x: 1000, y: 0 },
    ],
    'avenue',
  )
  city.nodes.at(-1)!.gateway = { name: 'East', through: 0, inbound: 500, outbound: 500 }
  const site = (x: number) => [
    { x, y: 15 },
    { x: x + 120, y: 15 },
    { x: x + 120, y: 130 },
    { x, y: 130 },
  ]
  const factory = district(city, site(10), 'industry', 3)
  const home = district(city, site(420), 'housing', 3)
  home.occupied = home.capacity
  const game = new Game(city, 8 * 3600)
  game.measureLand()
  return { city, factory, game }
}
test('effective job mass raises productivity faster in business services', () => {
  const gain = (sector: 'industry' | 'office') =>
    productivity(sector, 19900) / productivity(sector, 9900)
  assert.ok(Math.abs(gain('industry') - 2 ** 0.024) < 1e-8)
  assert.ok(Math.abs(gain('office') - 2 ** 0.083) < 1e-8)
})
test('a road export order is lost to outside competitors if freight is barred', () => {
  const { city, factory, game } = works()
  compete(city, game.land.readings, game.sim.time)
  const first = factory.enterprise!
  assert.equal(first.gateway, city.nodes.at(-1)!.id)
  assert.ok(first.orders > 0)
  const demand = () => growthTarget(factory, defaults(), growthBalance(city), 0.75)!.target
  const connected = demand()
  city.roads.at(-1)!.policy = { exclude: ['truck'], from: 0, to: 24 }
  const closed = new Game(city, 9 * 3600)
  closed.measureLand()
  compete(city, closed.land.readings, closed.sim.time)
  assert.equal(factory.enterprise!.orders, 0)
  assert.ok(demand() < connected)
})
test('repeated swings in delivery time lose orders relative to a stable route with the same mean', () => {
  const { city, game, factory } = works()
  const sample = game.land.readings.get(factory.id)!
  for (let i = 0; i < 50; i++) {
    sample.freight = Math.exp(-600 / 1200)
    compete(city, game.land.readings, i * 900)
  }
  const initial = factory.enterprise!.orders
  for (let i = 50; i < 100; i++) {
    sample.freight = Math.exp(-(i % 2 ? 200 : 1000) / 1200)
    compete(city, game.land.readings, i * 900)
  }
  assert.ok(factory.enterprise!.orders < initial)
})
test('export freight uses actual trips from the winning factory and survives a save', () => {
  const { game, factory, city } = works()
  compete(city, game.land.readings, game.sim.time)
  const copy = Game.load(structuredClone(game.save()))
  const trips = copy.sim.demand.generate(game.sim.time, 3600, 10, new Random(19))
  const trucks = trips.filter((t) => t.purpose === 'Export')
  assert.ok(trucks.length > 0)
  assert.ok(
    trucks.every(
      (t) => t.vehicle === 'truck' && t.source === factory.id && t.target === city.nodes.at(-1)!.id,
    ),
  )
})
test('disabling competition cancels cached dispatches within the same minute', () => {
  const { game } = works()
  const loads = () =>
    game.sim.demand
      .generate(game.sim.time, 3600, 10, new Random(19))
      .filter((t) => t.purpose === 'Export')
  assert.ok(loads().length > 0)
  game.policy.economy = false
  game.updateMarkets()
  assert.equal(loads().length, 0)
})
test('a site adjoining the gateway still dispatches on a real section', () => {
  const { city, factory } = works()
  city.nodes[1].gateway = city.nodes.at(-1)!.gateway
  delete city.nodes.at(-1)!.gateway
  factory.frontage = city.roads[0].id
  const game = new Game(city)
  game.measureLand()
  assert.equal(factory.enterprise!.gateway, city.nodes[1].id)
  assert.equal(factory.enterprise!.origin, city.nodes[0].id)
})
