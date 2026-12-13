import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { View } from '../src/ui/view.ts'
import { applySetting } from '../src/ui/settings.ts'
import { districtControls, mobilitySettings } from '../src/ui/mobility/controls.ts'
import { mobilityOverview, mobilityPaint, mobilityHint } from '../src/ui/mobility/overview.ts'
import { corridor } from './fixture.ts'

test('legacy layouts opt into mobility while local defaults continue to follow city settings', () => {
  const city = corridor()
  delete city.mobility
  const game = new Game(city)
  const view = new View()
  const home = () => game.city.zones[0]
  const office = () => game.city.zones[1]
  assert.equal(districtControls(game, home()), '')
  assert.doesNotMatch(mobilitySettings(game), /mobility\/availability/)
  applySetting(game, view, 'mobility/enabled', true)
  assert.match(mobilitySettings(game), /mobility\/availability/)
  assert.match(districtControls(game, home()), /carAvailability/)
  assert.doesNotMatch(districtControls(game, home()), /parkingSpaces/)
  assert.match(districtControls(game, office()), /parkingSpaces/)
  assert.doesNotMatch(districtControls(game, office()), /carAvailability/)
  applySetting(game, view, 'mobility/parkingFee', 8)
  assert.match(districtControls(game, office()), /placeholder="8"/)
  game.undo()
  assert.match(districtControls(game, office()), /placeholder="0"/)
  applySetting(game, view, 'mobility/enabled', false)
  assert.equal(game.city.mobility, undefined)
})

test('parking can be prohibited at a destination and districts with no trips have no mode shares', () => {
  const city = corridor()
  city.mobility = {}
  const [home, office] = city.zones
  office.name = '<Centre>'
  office.parkingSpaces = 0
  const game = new Game(city)
  assert.ok(!mobilityPaint(game, 'parking').has(home.id))
  assert.ok(mobilityPaint(game, 'parking').has(office.id))
  assert.ok(!mobilityPaint(game, 'transit').has(office.id))
  assert.match(mobilityHint(game, office.id, 'parking'), /No spaces/)
  assert.match(mobilityOverview(game, 'parking'), /&lt;Centre&gt;/)
  assert.doesNotMatch(mobilityOverview(game, 'parking'), /NaN|Infinity|<Centre>/)
})

test('the transit layer includes park and ride while the district report keeps them separate', () => {
  const city = corridor()
  city.mobility = {}
  const game = new Game(city)
  game.sim.mobility.record(8, 9, 'parkRide', true, true)
  game.sim.mobility.record(8, 9, 'transit', false, false)
  game.sim.mobility.record(8, 9, 'taxi', true, true)
  const report = mobilityOverview(game, 'transit')
  assert.match(report, /66\.7%/)
  assert.match(report, /Transit without a car<\/span><span>1/)
  assert.match(report, /Parking full on request<\/span><span>2/)
  assert.match(mobilityHint(game, 8, 'transit'), /2 of 3/)
  assert.doesNotMatch(mobilityOverview(game, 'unserved'), /mobility-rank/)
})

test('direction and measure drive the map colours, hover, population denominator and ranking', () => {
  const city = corridor()
  city.mobility = {}
  const game = new Game(city)
  const [home, office] = city.zones
  home.occupied = 10
  office.occupied = 40
  const m = game.sim.mobility
  m.record(8, 9, 'car', true, false)
  m.record(9, 8, 'transit', false, false)
  m.record(9, 8, 'parkRide', true, false)
  assert.match(mobilityHint(game, 8, 'transit', 'origin', 'share'), /0 of 1/)
  assert.match(mobilityHint(game, 8, 'transit', 'destination', 'share'), /2 of 2/)
  assert.notEqual(
    mobilityPaint(game, 'transit', 'origin').get(8),
    mobilityPaint(game, 'transit', 'destination').get(8),
  )
  assert.match(mobilityHint(game, 8, 'transit', 'destination', 'rate'), /0.2.*resident/)
  assert.match(mobilityHint(game, 9, 'transit', 'origin', 'rate'), /0.05.*job/)
  assert.match(mobilityHint(game, 8, 'transit', 'destination', 'volume'), /2 requests/)
  const html = mobilityOverview(game, 'transit', 'both', 'rate')
  assert.ok(html.indexOf('zone-id/8') < html.indexOf('zone-id/9'))
  office.occupied = 0
  assert.match(mobilityHint(game, 9, 'transit', 'origin', 'rate'), /No occupied jobs/)
})
