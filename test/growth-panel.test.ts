import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { growthPanel } from '../src/ui/growth.ts'
import { corridor } from './fixture.ts'
import { marketSettings, connectionsPanel } from '../src/ui/market.ts'
import { growthHint } from '../src/ui/development-overview.ts'

test('district diagnosis identifies both travel and employment constraints on occupied homes', () => {
  const game = new Game(corridor())
  const [home, office] = game.city.zones
  game.access.set(home.id, 0.5)
  office.occupied = 0
  const panel = growthPanel(game, home)
  assert.match(panel, /Access/)
  assert.match(panel, /3,000/)
  assert.match(panel, /Jobs/)
  assert.match(panel, /−/)
  assert.match(panel, /80% access/)
})

test('the forecast accounts for construction without altering the district', () => {
  const game = new Game(corridor())
  const [home, office] = game.city.zones
  home.capacity = 100
  home.occupied = 100
  home.polygon = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
  ]
  office.occupied = 55
  game.access.set(home.id, 1)
  home.construction = 23 * 3600
  const before = structuredClone(home)
  const panel = growthPanel(game, home)
  assert.match(panel, /356/)
  assert.match(panel, /95%/)
  assert.match(panel, /\+3/)
  assert.deepEqual(home, before)
  home.capacityLocked = true
  assert.match(growthPanel(game, home), /Locked/)
  game.policy.mode = 'fixed'
  assert.match(growthPanel(game, home), /Held/)
  home.use = 'airport'
  assert.doesNotMatch(growthPanel(game, home), /Construction|Occupancy target/)
})

test('a market edit updates forecasts and map labels immediately while links preserve names safely', () => {
  const city = corridor()
  city.zones[1].name = '<West & "South">'
  const game = new Game(city)
  const local = marketSettings(game)
  const before = growthHint(game, 8, 'access')
  game.policy.market = 'regional'
  assert.notEqual(marketSettings(game), local)
  assert.notEqual(growthHint(game, 8, 'access'), before)
  const panel = connectionsPanel(game, 8)
  assert.match(panel, /Regional/)
  assert.match(panel, /zone-id\/9/)
  assert.match(panel, /&lt;West &amp; &quot;South&quot;&gt;/)
  assert.match(panel, /min travel cost/)
  game.policy.mode = 'planned'
  assert.equal(marketSettings(game), '')
})

test('a gateway link opens its junction and a severed road is listed without a link', () => {
  const city = corridor()
  city.nodes[3].gateway = { name: 'North', inbound: 0, outbound: 900, through: 0 }
  const game = new Game(city)
  assert.match(connectionsPanel(game, 8), /node-id\/4/)
  game.edit((c) => {
    c.roads[1].closed = true
  })
  assert.match(connectionsPanel(game, 8), /No route/)
  assert.doesNotMatch(connectionsPanel(game, 8), /button|Infinity/)
})
