import assert from 'node:assert/strict'
import test from 'node:test'
import { landSurvey } from '../src/ui/land/maps.ts'
import { Game } from '../src/city/game.ts'
import { addDistrict } from '../src/districts/model.ts'
import { outputHistory, outputChange, outputSummary, valueAdded } from '../src/economy/output.ts'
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
  assert.equal(landSurvey(game, 'output').legend.length, 0)
  assert.doesNotMatch(districtStudy(game, east.id, [office]), /Value added/)
  assert.match(developmentOverview(game, 'output'), /Regional competition/)
  game.policy.economy = true
  game.updateMarkets()
  assert.equal(landSurvey(game, 'output').legend.length, 5)
  assert.equal(growthPaint(game, 'output').size, 2)
})

test('a district retains the first reading of each quarter and a day of output history', () => {
  const { game, office, east } = town()
  const start = game.sim.time
  const first = outputHistory(game.land.history, east.id)[0]
  assert.equal(first.time, start)
  for (let i = 0; i < 2; i++) {
    office.occupied = 100 + i * 10
    game.land.invalidate()
    game.measureLand()
  }
  assert.deepEqual(outputHistory(game.land.history, east.id), [first])
  game.sim.tick += 2250
  game.measureLand()
  const records = outputHistory(game.land.history, east.id)
  assert.equal(records[1].jobs, 110)
  assert.equal(records[1].value, valueAdded(office))
  assert.equal(outputHistory(game.land.history)[1].jobs, 130)
  assert.match(districtStudy(game, east.id, [office]), /Output history/)
  for (let i = 0; i < 98; i++) {
    game.sim.tick += 2250
    game.measureLand()
  }
  const copy = Game.load(JSON.parse(JSON.stringify(game.save())))
  const day = outputHistory(copy.land.history, east.id)
  assert.equal(day.length, 97)
  assert.equal(day[0].time, start + 3 * 900)
  assert.equal(day.at(-1)!.time, game.sim.time)
  game.policy.economy = false
  game.sim.tick += 2250
  game.measureLand()
  game.policy.economy = true
  game.sim.tick += 2250
  game.measureLand()
  assert.equal(outputHistory(game.land.history, east.id).length, 1)
})

test('employment and output per job explain the change in value added', () => {
  const parts = outputChange({ jobs: 80, value: 88 }, { jobs: 100, value: 120 })
  assert.ok(Math.abs(parts.jobs - 23) < 1e-8)
  assert.ok(Math.abs(parts.productivity - 9) < 1e-8)
  assert.deepEqual(outputChange({ jobs: 0, value: 0 }, { jobs: 10, value: 11 }), {
    jobs: 11,
    productivity: 0,
  })
})

test('output on a quarter-hour boundary includes the same occupancy update as the inspector', () => {
  const { game, office, east } = town()
  game.sim.tick += 2249
  game.step()
  const last = outputHistory(game.land.history, east.id).at(-1)!
  assert.equal(last.jobs, office.occupied)
  assert.equal(last.value, valueAdded(office))
})
