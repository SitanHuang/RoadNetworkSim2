import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { addDistrict } from '../src/districts/model.ts'
import { outputSummary, valueAdded } from '../src/economy/output.ts'
import { developmentOverview, growthPaint } from '../src/ui/development-overview.ts'
import { districtStudy } from '../src/ui/land/inspector.ts'
import { corridor } from './fixture.ts'

function town() {
  const city = corridor()
  const [home, office] = city.zones
  const shop = { ...office, id: city.next++, use: 'retail' as const, polygon: home.polygon }
  city.zones.push(shop)
  const east = addDistrict(
    city,
    [
      { x: 900, y: -100 },
      { x: 1300, y: -100 },
      { x: 1300, y: 100 },
      { x: 900, y: 100 },
    ],
    'East & West',
  )
  const game = new Game(city)
  game.measureLand()
  office.occupied = 80
  office.enterprise!.productivity = 1.1
  office.enterprise!.orders = 12
  shop.occupied = 20
  shop.enterprise!.productivity = 0.9
  return { game, home, office, shop, east }
}

test('value added counts filled jobs at workplaces and includes regional orders once', () => {
  const { game, home, office, shop } = town()
  assert.equal(valueAdded(home), undefined)
  assert.equal(valueAdded(office), 88)
  assert.deepEqual(outputSummary(game.city.zones), { jobs: 100, output: 106, productivity: 1.06 })
  shop.occupied = 0
  assert.equal(valueAdded(shop), 0)
  assert.equal(outputSummary([shop]).productivity, undefined)
  office.use = 'school'
  assert.equal(valueAdded(office), undefined)
  assert.equal(outputSummary(game.city.zones).output, 0)
})

test('output is attributed to the workplace district and includes unassigned workplaces in the city', () => {
  const { game, home, office, east } = town()
  const report = developmentOverview(game, 'output')
  assert.match(report, /City value added.*106/)
  assert.match(report, /East &amp; West.*88/)
  assert.match(report, /Outside districts.*18/)
  assert.match(report, /help\/output/)
  const district = districtStudy(game, east.id, [office])
  assert.match(district, /Value added.*88/)
  assert.match(district, /Output per job.*110\.0/)
  assert.doesNotMatch(districtStudy(game, east.id, [home]), /Value added/)
})

test('turning regional competition off clears output in a paused map', () => {
  const { game, east, office } = town()
  assert.equal(growthPaint(game, 'output').size, 2)
  game.policy.economy = false
  game.updateMarkets()
  assert.equal(growthPaint(game, 'output').size, 0)
  assert.doesNotMatch(districtStudy(game, east.id, [office]), /Value added/)
  assert.match(developmentOverview(game, 'output'), /Regional competition/)
  game.policy.economy = true
  game.updateMarkets()
  assert.equal(growthPaint(game, 'output').size, 2)
})
